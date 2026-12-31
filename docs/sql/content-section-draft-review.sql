-- Candidate only; never apply to a hosted database without separately reviewed activation.
create function public.mc_section_draft_review(p_slot text,p_staff uuid,p_version text,p_expected uuid,p_title text,p_body text,p_photo text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare allowed text[]; version text; v_slug text; v_draft jsonb; v_revision uuid; v_next jsonb; v_found boolean;
begin
 perform 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
 if not found then raise exception 'staff permission required' using errcode='42501'; end if;
 case p_slot
 when 'home:guided-tours' then version:='08629c2c067c8b9a18d19f29a32b8016fc955131e75d2013109b96138cf2b3fa'; allowed:=array['creek.webp','trailhead-rides.webp','blue-loop.webp']::text[];
 when 'home:utv-rentals' then version:='8aa1796d30bba09f71df40fe47a0b10bdd0aa4601bd92cbbaac783e3a248ca66'; allowed:=array['utv-rental-fleet.webp','trailhead-rides.webp']::text[];
 when 'home:lodging' then version:='2fe893ca66f9867b87676f9f8be6ded3902b8973cf6f131fb6e4a0d9f42e784f'; allowed:=array['deluxe-double-queen-example.webp','campground-overview.webp','rustic-cabin-example.webp']::text[];
 when 'lodging:cabins' then version:='e06a089bf7b068639c904a3c1562844a05123190575a9b780175233ea57e58d7'; allowed:=array['deluxe-double-queen-example.webp','bunk-cabin-example.webp','rustic-cabin-example.webp','deluxe-single-queen-example.webp']::text[];
 when 'lodging:rv-sites' then version:='60b06d49a6aa4fb9c79aba449c4d61f0691ca9b0be9821b64b520dc716d613e9'; allowed:=array['full-hookup-example.webp','water-electric-example.webp']::text[];
 when 'lodging:tent-camping' then version:='0b33aed974077942e992375112c48b124bbe3495c45d2e9ce0e6418e9e56c99f'; allowed:=array['tent-camp-example.webp']::text[];
 when 'cabins:deluxe-double' then version:='f5b504b9f3300ef02e4c8a21fcf8d99869777cc47ff9140c745da90bd01a2dec'; allowed:=array['deluxe-double-queen-example.webp']::text[];
 when 'cabins:deluxe-single' then version:='6aa5f95d98e96da5be2bd56920d4b4d7d2a3b71a45c38b14991e3f2b3141a4c0'; allowed:=array['deluxe-single-queen-example.webp']::text[];
 when 'cabins:bunk' then version:='25b7e7d438221983285d1774018f19dcd351c26cc64cf9323844f1908da55832'; allowed:=array['bunk-cabin-example.webp']::text[];
 when 'cabins:rustic' then version:='1c9b9e88db9b00feb56741ecff34ab849f3d34a974b113f6c27dd14386db7342'; allowed:=array['rustic-cabin-example.webp']::text[];
 when 'camping-and-rv-sites:full-hookup' then version:='45b9dc91a091b84454f514457368f349dbcfa32b2550fe04eb5b023662a23d61'; allowed:=array['full-hookup-example.webp']::text[];
 when 'camping-and-rv-sites:water-electric' then version:='8d093246620c3affe2ecc56c80117ed7dcf4eed2ac482ded129161582f20148e'; allowed:=array['water-electric-example.webp']::text[];
 when 'guided-tours:blue-loop' then version:='b266bf85a48aaf1b2a2c3be1e3182e8fd395ba7c1ca0d41c5c75c9fabdfff8be'; allowed:=array['blue-loop.webp']::text[];
 when 'guided-tours:frog-bayou' then version:='e2221b459528789a68bfe8d7132162ed81d7db8a21b6063fe491647cceec0b4c'; allowed:=array['frog.webp','frog-falls-family.webp']::text[];
 when 'guided-tours:mountain-fork' then version:='dddbfa9ac707d4b5a53f041db08720e0710ee32b04de92b2a2f7d29ae389dda3'; allowed:=array['mountain.webp']::text[];
 when 'guided-tours:oark-loop' then version:='1367bf2ef12c27b5c0d36232565254bdea4db930cb473440a55e1556ee7d186e'; allowed:=array['oark.webp']::text[];
 when 'guided-tours:bigfoot' then version:='170e01fa20888c787bc8ee977acdc6a0d6d4a2874d16a4423f0b58bff54547fa'; allowed:=array['bigfoot-ride.webp']::text[];
 when 'guided-tours:custom-group' then version:='1f03f07094aaccd873ec5ccba1fa1a7e9802a43f3fd2ee89e82b9add0592e6dc'; allowed:=array['trailhead-rides.webp']::text[];
 when 'utv-rentals:rental-intro' then version:='cf1d32aceee7e9e63b5f7d420ffa7b50b998e6777e06dbec9895f4dbec564fe4'; allowed:=array[]::text[];
 when 'about:weekend' then version:='16b9360e652577c585db61a677ada9e4badaa7d70f695afeec4a2c4d3208e1f9'; allowed:=array[]::text[];
 else raise exception 'unknown slot';
 end case;
 if p_version is distinct from version then raise exception 'unknown source version'; end if;
 v_slug:='section:'||p_slot;
 perform pg_catalog.pg_advisory_xact_lock(104729,pg_catalog.hashtext(v_slug));
 select draft into v_draft from public.mc_content where slug=v_slug for update;
 v_found:=found;
 if v_found then
  if jsonb_typeof(v_draft) is distinct from 'object' then raise exception 'existing section draft requires review'; end if;
  if not(v_draft ?& array['title','body','photo','sourceVersion','revision']) or (select count(*) from jsonb_object_keys(v_draft))<>5
   or jsonb_typeof(v_draft->'title') is distinct from 'string' or jsonb_typeof(v_draft->'body') is distinct from 'string'
   or v_draft->>'sourceVersion' is distinct from p_version or coalesce(v_draft->>'revision','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or (case when cardinality(allowed)=0 then v_draft->'photo' is distinct from 'null'::jsonb
       else jsonb_typeof(v_draft->'photo') is distinct from 'string' or not(coalesce(v_draft->>'photo','')=any(allowed)) end)
   or char_length(v_draft->>'title') not between 1 and 180 or char_length(v_draft->>'body') not between 1 and 1200
   or v_draft->>'title' ~ '[<>[:cntrl:]]' or v_draft->>'body' ~ '[<>[:cntrl:]]'
   or v_draft->>'title'<>btrim(v_draft->>'title') or v_draft->>'body'<>btrim(v_draft->>'body')
  then raise exception 'existing section draft requires review'; end if;
  v_revision:=(v_draft->>'revision')::uuid;
 end if;
 if p_title is null and p_body is null and p_photo is null and p_expected is null then return v_draft; end if;
 if p_expected is distinct from v_revision then raise exception 'stale revision'; end if;
 if p_title is null or p_body is null or char_length(p_title) not between 1 and 180 or char_length(p_body) not between 1 and 1200
 or p_title<>btrim(p_title) or p_body<>btrim(p_body) or p_title ~ '[<>[:cntrl:]]' or p_body ~ '[<>[:cntrl:]]'
 or (case when cardinality(allowed)=0 then p_photo is not null else p_photo is null or not(p_photo=any(allowed)) end)
 then raise exception 'invalid section draft'; end if;
 v_next:=jsonb_build_object('title',p_title,'body',p_body,'photo',p_photo,'sourceVersion',p_version,'revision',gen_random_uuid());
 if v_found then update public.mc_content set draft=v_next,updated_at=clock_timestamp() where slug=v_slug;
 else insert into public.mc_content(slug,draft) values(v_slug,v_next); end if;
 insert into public.mc_audit(staff_id,action,details) values(p_staff,'content.section.draft',jsonb_build_object('slot',p_slot,'revision',v_next->>'revision'));
 return v_next;
end $$;
revoke all on function public.mc_section_draft_review(text,uuid,text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.mc_section_draft_review(text,uuid,text,uuid,text,text,text) to service_role;
