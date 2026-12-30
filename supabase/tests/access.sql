-- Run as postgres against a disposable migrated Supabase database. All writes roll back.
begin;
set local plpgsql.check_asserts = on;
insert into auth.users(id) values
  ('20261230-0000-4000-8000-000000000001'),
  ('20261230-0000-4000-8000-000000000002');

set local role authenticated;
set local "request.jwt.claims" = '{"sub":"20261230-0000-4000-8000-000000000001","user_metadata":{"ciei_moderator":true}}';

do $$
declare
  content jsonb := '{"v":1,"iv":"a0_123456789-abc","data":"abcdefghij1234567890_-"}';
  invalid jsonb;
  ids text[];
  initial uuid;
  current_rev uuid := gen_random_uuid();
  returned uuid;
  returned_count integer;
begin
  insert into public.ciei_vaults(packet) values (content) returning revision into initial;
  assert (select packet = content and user_id = auth.uid() from public.ciei_vaults);
  begin
    insert into public.ciei_vaults(packet) values (content);
    raise exception 'Accepted a second vault for one account';
  exception when unique_violation then null;
  end;
  begin
    insert into public.ciei_vaults(user_id, packet) values ('20261230-0000-4000-8000-000000000002', content);
    raise exception 'Wrote a vault for another user';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.ciei_vaults set user_id = '20261230-0000-4000-8000-000000000002';
    raise exception 'Changed vault ownership';
  exception when insufficient_privilege then null;
  end;
  foreach invalid in array array[
    content - 'iv', content - 'v', content - 'data',
    content || '{"profiles":[]}', content || '{"v":2}', content || '{"iv":"bad"}',
    content || '{"data":"plain text with spaces!"}', content || '{"data":null}',
    content || jsonb_build_object('data', repeat('a', 700001))
  ] loop
    begin
      update public.ciei_vaults set packet = invalid;
      raise exception 'Accepted a malformed packet';
    exception when check_violation then null;
    end;
  end loop;
  update public.ciei_vaults set revision = current_rev, packet = content where revision = initial
    returning revision into returned;
  assert found and returned = current_rev;
  update public.ciei_vaults set revision = gen_random_uuid() where revision = initial;
  assert not found, 'Stale update matched';
  delete from public.ciei_vaults where revision = initial;
  assert not found, 'Stale delete matched';

  insert into public.ciei_dishes(dish_name, restaurant_name, restaurant_city, ingredient_ids)
    values ('Test RLS 1', 'Chez Léa', 'Lyon', array['porc', 'label_vegan']);
  -- PostgREST can request a constant when no representation is requested.
  insert into public.ciei_dishes(dish_name, ingredient_ids)
    values ('Test RLS 2', array['poulet']) returning 1 into returned_count;
  assert returned_count = 1;
  assert not exists (select from public.ciei_dishes), 'Submission visible before review';
  update public.ciei_dishes set status = 'community_verified';
  assert not found, 'User metadata granted moderator rights';
  begin
    insert into public.ciei_dishes(dish_name, ingredient_ids, status)
      values ('Rogue', array['porc'], 'community_verified');
    raise exception 'Allowed self-approval';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.ciei_dishes(dish_name, ingredient_ids)
      values ('Rogue', array['porc']) returning id into initial;
    raise exception 'Returned a pending submission';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.ciei_dishes(dish_name, ingredient_ids) values (E'Bad\nname', array['porc']);
    raise exception 'Accepted a multiline dish name';
  exception when check_violation then null;
  end;
  for ids in select * from (values
    ('{}'::text[]), (array[null]::text[]), (array['foo,bar']), (array['invalid id']),
    (array['']), (array[repeat('a', 65)]), (array_fill('x'::text, array[101])), (array[['abc']])
  ) as invalid_ids(v) loop
    begin
      insert into public.ciei_dishes(dish_name, ingredient_ids) values ('Test', ids);
      raise exception 'Invalid ingredients accepted: %', ids;
    exception when check_violation then null;
    end;
  end loop;
end
$$;

set local "request.jwt.claims" = '{"sub":"20261230-0000-4000-8000-000000000002","app_metadata":{"ciei_moderator":true}}';
do $$
begin
  assert not exists (select from public.ciei_vaults), 'Moderator read another vault';
  update public.ciei_vaults set revision = gen_random_uuid();
  assert not found, 'Moderator wrote another vault';
  delete from public.ciei_vaults;
  assert not found, 'Moderator deleted another vault';
  insert into public.ciei_vaults(packet) values ('{"v":1,"iv":"abcdefghijklmnop","data":"abcdefghij1234567890_-"}');
  delete from public.ciei_vaults where user_id = auth.uid();
  assert found, 'Owner cannot delete their vault';

  assert (select count(*) = 2 from public.ciei_dishes where status = 'pending_review');
  begin
    update public.ciei_dishes set dish_name = 'Tampered';
    raise exception 'Moderator changed dish content';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.ciei_dishes set status = 'trusted';
    raise exception 'Invalid status accepted';
  exception when check_violation then null;
  end;
  update public.ciei_dishes set status = 'community_verified' where dish_name = 'Test RLS 1';
  assert found;
  update public.ciei_dishes set status = 'rejected' where dish_name = 'Test RLS 2';
  assert found;
end
$$;

set local "request.jwt.claims" = '{"sub":"20261230-0000-4000-8000-000000000001"}';
do $$
begin
  assert (select count(*) = 1 from public.ciei_vaults);
  assert (select status = 'community_verified' from public.ciei_dishes);
  update public.ciei_dishes set status = 'rejected';
  assert not found, 'Reviewer privileges leaked';
end
$$;

set local role anon;
set local "request.jwt.claims" = '{}';
do $$
begin
  assert (select status = 'community_verified' from public.ciei_dishes);
  begin
    perform 1 from public.ciei_vaults;
    raise exception 'Anonymous vault access';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.ciei_dishes(dish_name, ingredient_ids) values ('Anon', array['porc']);
    raise exception 'Anonymous submission';
  exception when insufficient_privilege then null;
  end;
end
$$;
reset role;
delete from auth.users where id = '20261230-0000-4000-8000-000000000001';
do $$
begin
  assert not exists (select from public.ciei_vaults), 'Vault survived account deletion';
end
$$;
rollback;
