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
    when 'food-and-essentials' then '3eb86f8ef2f054a27badbd0b338841e5955da41412f034f8bfe7c291bb039231'
    when 'ride-your-own' then 'b47b50cb856377db0e78bfb11354ac7f83abff2f0baa1515a165442b1802506b'
    when 'group-tours' then '510c8b9621fbb2e780117ada0a7f901c139330435eb4ca8f31a580d08b83482d'
    when 'things-to-do' then 'a04cdcacfff7786afc777f5fb48fa826836f501015e632fde4c14cbe5bd5d1c2'
    when 'faq' then '90d416975df1508676dd1f4cdea18caa4774f404f3210630665821dc13ca6ec6'
    when 'contact' then '1685af0efe486142c148e8d3422347413f76ded9f1ec1dfcc878a70900b8527e'
    when 'gallery' then '6dd43d440d2bdb8905d49dd257631a8a5966041d16c6c77ecd1950c8d0b908c5'
    when 'events' then '759af05d49d17df507588c37e7b16236a17c7fae8fa7e2900003467e046761a9'
    when 'blog' then '19ac1b38d41c4684775ef70aa4ac2868bb87c364ea79c8b608620f30d6f317ca'
    when 'about-the-property' then 'a183a5a0f3d50136d12f4fe957508ecea4a49cb95caf1921fed8138bf4757ab4'
    when 'bigfoot-tracks-and-ozark-heritage-tour' then '148cb1e9b0a4afd670af1b193165e38837e487df4a574c0ab91f5d4f19cc7906'
    when 'ozark-trail-map' then '022b492dbb729e68c3e7b918f3e099936415a87b5557c0847a8bd1118bf3e649'
    when 'ozark-st-francis-national-forest-ohv-trail-system' then 'ef9f71db7da1035f45a055da6f9f5d0a0271c0cb5a040a0ca720ebfa66348021'
    when 'mill-creek-ohv-trail-system' then '99823ae874b33a569a26551fbd808dfa308f79b4784e2a319dd041e6178da755'
    when 'what-to-wear-utv-rental-ozarks' then 'a2061b55fd4fdd5e742cbfd038dd0e489ca907ab79833e9f41d06cc8ae9f3e30'
    when 'beginner-s-guide-what-to-know-before-your-first-utv' then 'e14ab8f16cfdb4cf266e52b9c573615e3d93bd6384434bed129f8a3cf65c9979'
    when 'how-to-prepare-your-rv-for-a-trip-to-the-ozarks' then '42f8d3f339014a8d09aa4d2616da94583038feb998973e9df98ab56dbcc70d83'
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
