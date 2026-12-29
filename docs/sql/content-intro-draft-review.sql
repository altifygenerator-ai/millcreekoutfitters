-- Review candidate only. Do not apply automatically or enable the staff flag.
-- Only the draft column of the existing private content table is writable.
create function public.mc_intro_draft_review(p_page text, p_staff uuid, p_version text,
  p_expected uuid,p_headline text,p_intro text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_expected text; v_slug text; v_current jsonb; v_revision uuid; v_next jsonb; v_found boolean;
begin
  perform 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
  if not found then raise exception 'staff permission required' using errcode='42501'; end if;
  v_expected := case p_page
    when 'home' then '25f8ec75691562f39c3faeb02b2967db97686a27306d0d93d0ec25d265b6a649'
    when 'lodging' then 'a81eb9262f1d81420afe48a80946193dc8dff5fe2c2436a814fcf03eec908057'
    when 'cabins' then '69b8e100376871943082d276599bea458d357cde222543c601710e187843b37f'
    when 'camping-and-rv-sites' then '6525963488393077dc2dcebc3ecbc203a8beb6fb7e8ac5603982b26bd0cfb460'
    when 'utv-rentals' then 'ad37ac4c51684dd2a78b12d76a2e0009c192e8a8839a0188856e4cb9bf501e9a'
    when 'guided-tours' then '7121a96cfd5431e52576439142b378adf11e5f5df16b29d404d221315c6d0aa3'
    when 'about' then 'c01288cd006fb89964abac1c1c160ec6cf5fa5129b382e3353b2e54c6d7756a5'
    else null end;
  if v_expected is null or p_version is distinct from v_expected then raise exception 'unknown page or source version'; end if;
  v_slug := 'intro:' || p_page;
  perform pg_catalog.pg_advisory_xact_lock(104729, pg_catalog.hashtext(v_slug));
  select draft into v_current from public.mc_content where slug=v_slug for update;
  v_found := found;
  if v_found then
    if jsonb_typeof(v_current) is distinct from 'object'
      or not (v_current ?& array['headline','intro','revision','sourceVersion'])
      or (select count(*) from jsonb_object_keys(v_current))<>4
      or jsonb_typeof(v_current->'revision') is distinct from 'string'
      or (v_current->>'revision') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or (v_current->>'sourceVersion') is distinct from p_version
      or jsonb_typeof(v_current->'headline') is distinct from 'string'
      or jsonb_typeof(v_current->'intro') is distinct from 'string' then
      raise exception 'existing draft requires review';
    end if;
    v_revision := (v_current->>'revision')::uuid;
  end if;
  if p_headline is null and p_intro is null and p_expected is null then return v_current; end if;
  if p_expected is distinct from v_revision then raise exception 'stale revision'; end if;
  if p_headline is null or p_intro is null
    or char_length(p_headline) not between 1 and 180 or char_length(p_intro) not between 1 and 1200
    or p_headline <> btrim(p_headline) or p_intro <> btrim(p_intro)
    or p_headline ~ '[<>[:cntrl:]]' or p_intro ~ '[<>[:cntrl:]]' then raise exception 'invalid plain text'; end if;
  v_next := jsonb_build_object('headline',p_headline,'intro',p_intro,
    'revision',gen_random_uuid(),'sourceVersion',p_version);
  if v_found then
    update public.mc_content set draft=v_next,updated_at=clock_timestamp() where slug=v_slug;
  else
    insert into public.mc_content(slug,draft) values(v_slug,v_next);
  end if;
  insert into public.mc_audit(staff_id,action,details)
    values(p_staff,'content.intro.draft',jsonb_build_object('page',p_page,'revision',v_next->>'revision'));
  return v_next;
end $$;
revoke all on function public.mc_intro_draft_review(text,uuid,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.mc_intro_draft_review(text,uuid,text,uuid,text,text) to service_role;
