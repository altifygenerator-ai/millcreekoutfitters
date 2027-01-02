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
 when 'home:basecamp' then version:='250a3997c16ab0021e85a5f94713f806c5dc3be4ac93f39d71fa7f828b986d70'; allowed:=array[]::text[];
 when 'home:meet-the-team' then version:='266160f6f20af96e232095a4252604a72e3424456ff025387f572eaa966f5711'; allowed:=array[]::text[];
 when 'about:founder' then version:='46d89e8956b70e40717970283962730254f83d13637a07fb5997dfc06f0a678a'; allowed:=array[]::text[];
 when 'food-and-essentials:combs-cafe' then version:='8cd4834f2f3dfe5305f5c11294146504e3b51321bc8236e57797c3781c1a450d'; allowed:=array[]::text[];
 when 'food-and-essentials:aharts-store' then version:='55c02dd5dc010244e396754b4171d0265ffc0e9650397a4a386363c92207d776'; allowed:=array[]::text[];
 when 'food-and-essentials:pig-trail-cafe' then version:='3017ac3c13d7c9dc93fcd6f89562f607e6915846e1608c0666fdbca568185452'; allowed:=array[]::text[];
 when 'food-and-essentials:dollar-general' then version:='4efdd8a8e8a5bfd0115ade0b382a320d7ebccfb5d419ebc0e36d82fb9736d8a7'; allowed:=array[]::text[];
 when 'ride-your-own:why-guide' then version:='f27239f6eb8b16538218ed985a322d1c2b36b14c747fa4093e9d04149102423d'; allowed:=array[]::text[];
 when 'group-tours:plan-group' then version:='1c9a67e6688b865ec8221b01d738141e410a5e29e7adc339ce0d1b36b41eb2dc'; allowed:=array[]::text[];
 when 'ride-your-own:blue-loop' then version:='ff58f9c2d6b541a218fd53216a5f3111640056712f4e0732c5b3cd32bd2c78d8'; allowed:=array['blue-loop.webp']::text[];
 when 'ride-your-own:frog-bayou' then version:='75c0e1a13683b433d4126155e1153ea0293aaa572aa63836199fa30156dbca0d'; allowed:=array['frog.webp','frog-falls-family.webp']::text[];
 when 'ride-your-own:mountain-fork' then version:='a9549bdc26ac2b6963ddabee35b7550b209194e2d32603a88c65c1f4809d8fbb'; allowed:=array['mountain.webp']::text[];
 when 'ride-your-own:oark-loop' then version:='f8c12a99b16a808af1abc7a36aad9121aea16c3c7cd3089b41161124abee9dfd'; allowed:=array['oark.webp']::text[];
 when 'ride-your-own:bigfoot' then version:='adc5baab891eba88d2337c624cc7d598a6bd7e5cfe8e1714ea5005c774fb44ca'; allowed:=array['bigfoot-ride.webp']::text[];
 when 'group-tours:blue-loop' then version:='c808f4700d5d2cdec410b5dc861552e9e34bc19f28ad7866a221ce52dfa58f99'; allowed:=array['blue-loop.webp']::text[];
 when 'group-tours:frog-bayou' then version:='1fca2ecacff63c85d34931eaec5dfe28064d233275dd1c122163c15242e98c50'; allowed:=array['frog.webp','frog-falls-family.webp']::text[];
 when 'group-tours:mountain-fork' then version:='f17a29acb7ce8374f8dce9a695935c19818ae5ce6305869e59671c5e5c98e2bc'; allowed:=array['mountain.webp']::text[];
 when 'group-tours:oark-loop' then version:='d672ae8726f0dfdbbc2d4abf76ba714a90f2a1e3e07769a167b02832052ddb33'; allowed:=array['oark.webp']::text[];
 when 'group-tours:bigfoot' then version:='b6db345aad5f7448c1a00683e4f88152e1c852f78e12c643885387f4bab4d525'; allowed:=array['bigfoot-ride.webp']::text[];
 when 'faq:what-is-mill-creek-outfitters' then version:='e68ff29326e032e213d8e0ac783e995cd29250f6194efac311a933b97bfeeae2'; allowed:=array[]::text[];
 when 'faq:where-are-you-located' then version:='9d1c147e1547e59d6ce1862596e33f1580350e6296878ddb4adf5fd3a7420fb4'; allowed:=array[]::text[];
 when 'faq:how-long-should-we-stay' then version:='51977fc830ccbdfb71a817453704a561897a9f4ee8f299e7a521cd46d52e746c'; allowed:=array[]::text[];
 when 'faq:what-should-we-bring' then version:='ba7ab38b8e34adc529bfc169610404d5e9e1d99e907e68e50103e3daceffae72'; allowed:=array[]::text[];
 when 'faq:do-i-need-to-trailer-my-utv-to-the-trails' then version:='93eeb5265534656848f5c822677e56575e3de58882e0f5d01691291dd28f1457'; allowed:=array[]::text[];
 when 'faq:what-are-the-trails-like' then version:='479c5952344c72de2c5843878b3a29bc3e9788da16a4a46bb11af81b9c55d914'; allowed:=array[]::text[];
 when 'faq:are-waterfalls-always-flowing' then version:='bcb9ad782109204bcbf7542a036f6b5c2972be5bdfeed597a9873a2423414b89'; allowed:=array[]::text[];
 when 'faq:which-tour-is-best-for-beginners' then version:='83ae92efa623546c51a6bde4b2e714ddb6f79c4fec436e775ea6a40c974dffbf'; allowed:=array[]::text[];
 when 'faq:can-i-bring-my-own-utv' then version:='d3ec900417f76162cf47d45915c2f392b94345906e7a7d33563117c155c03eba'; allowed:=array[]::text[];
 when 'faq:how-many-seats-are-available' then version:='0f4bd9a4dc56ac4f5a282872e084b20b11283eb991dbd7f01fefc7604f698df7'; allowed:=array[]::text[];
 when 'faq:is-wifi-available' then version:='585021b29904268ef1e8fc6cc5f8ddcabdccd0e1aa09015aef9e7288cf2c20b5'; allowed:=array[]::text[];
 when 'faq:are-rv-sites-full-hookup' then version:='3489f4980238d47af71de35c1cd63f4ea0cf04b4b86e39608c06a134973347d8'; allowed:=array[]::text[];
 when 'faq:do-i-need-to-bring-bedding' then version:='7129d06d5ec29417ede2e332deea7775126daf0ea0695d5a75c70f615daa17ff'; allowed:=array[]::text[];
 when 'faq:can-you-help-me-plan-my-trip' then version:='ede851ed46d79f727000531b3357ff25fc2140a8f1333d6707ab665a96733e66'; allowed:=array[]::text[];
 when 'gallery:photo-1' then version:='c30a739c94dd428c0238c21d19f186a4e82a1621a9bb882e64a3080fe0516956'; allowed:=array['blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-2' then version:='2c8d205177a4719093a9e29054342f3037d87d9a30139ecb0edde64b63007d1c'; allowed:=array['frog-falls-family.webp','blue-loop.webp','mountain.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-3' then version:='ff76897cd1ab4e652d8dd0cf887f1faa75a561ea14ee19e0397f7e60e7744f17'; allowed:=array['mountain.webp','blue-loop.webp','frog-falls-family.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-4' then version:='628272ecde4252ac7db2b68a8fe383e5c454213ac98ff8b2c8f0cd5b8eafb33f'; allowed:=array['cabin-row.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-5' then version:='ef2c49eade4593f42e190fd2e7727e0cfbd53e3a1ca6ce5cd20e6c84abb4fd65'; allowed:=array['campground-overview.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-6' then version:='4ef636b40121dedff2667b6770d60cd82c7c4ee4f24a3367509f4e7ea09fef2f'; allowed:=array['utv-rental-fleet.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','campground-overview.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-7' then version:='abe9e76819ff434b0659c8746403ca02a5836d583fceb2b73c87760aabc355a5'; allowed:=array['tent-camp-example.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-8' then version:='1feb53f0d2abf5278d3e64ff6e59386d85b13b9395b85e6b0b3c1b0ec315033b'; allowed:=array['bathhouse-example.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-9' then version:='f364a43735a26b41b40fd03a95aad0253d1af13a1681fcd3098cdb6ee4360874'; allowed:=array['campfire-example.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campgrounds-dusk.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-10' then version:='f45bbb7a5025c41572335c5c9c587fbcce2adea6279dd19982175b1d33086992'; allowed:=array['campgrounds-dusk.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','oark.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-11' then version:='3c47272aba2b00078f5766b7c2953b5dc6699d2da2ce05824882a9db9a04b749'; allowed:=array['oark.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','trailhead-rides.webp']::text[];
 when 'gallery:photo-12' then version:='dcefffb96f4269f3a5a10fbd044b06d84cb8db9a969d5f900e66ae358e52d779'; allowed:=array['trailhead-rides.webp','blue-loop.webp','frog-falls-family.webp','mountain.webp','cabin-row.webp','campground-overview.webp','utv-rental-fleet.webp','tent-camp-example.webp','bathhouse-example.webp','campfire-example.webp','campgrounds-dusk.webp','oark.webp']::text[];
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
