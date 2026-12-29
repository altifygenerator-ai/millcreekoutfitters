-- Candidate only; do not apply to a hosted database or enable a flag.
create function public.mc_presentation_draft_review(p_page text,p_staff uuid,p_version text,p_expected uuid,p_hero text,p_tours_visible boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare allowed text[]; v_slug text; v_draft jsonb; v_revision uuid; v_next jsonb; v_found boolean;
begin
 perform 1 from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
 if not found then raise exception 'staff permission required' using errcode='42501'; end if;
 allowed:=case p_page
 when 'home' then array['mill-creek-hero-poster.webp','blue-loop.webp','campground-overview.webp','trailhead-rides.webp']
 when 'lodging' then array['cabin-row.webp','campground-overview.webp','campgrounds-dusk.webp']
 when 'cabins' then array['cabin.webp','deluxe-double-queen-example.webp','deluxe-single-queen-example.webp','bunk-cabin-example.webp','rustic-cabin-example.webp']
 when 'camping-and-rv-sites' then array['campground-overview.webp','full-hookup-example.webp','water-electric-example.webp']
 when 'utv-rentals' then array['utv-rental-fleet.webp','trailhead-rides.webp']
 when 'guided-tours' then array['trailhead-rides.webp','blue-loop.webp','frog.webp','mountain.webp','oark.webp','bigfoot-ride.webp']
 when 'about' then array['campgrounds-dusk.webp','campground-overview.webp','cabin-row.webp']
 else null end;
 if allowed is null or p_version is distinct from 'presentation-v3-video-review' then raise exception 'unknown page or source version'; end if;
 v_slug:='presentation:'||p_page;
 perform pg_catalog.pg_advisory_xact_lock(104729,pg_catalog.hashtext(v_slug));
 select draft into v_draft from public.mc_content where slug=v_slug for update;
 v_found:=found;
 if v_found then
  if jsonb_typeof(v_draft) is distinct from 'object' or not(v_draft ?& array['hero','toursVisible','sourceVersion','revision']) or (select count(*) from jsonb_object_keys(v_draft))<>4
   or jsonb_typeof(v_draft->'hero') is distinct from 'string' or not(coalesce(v_draft->>'hero','')=any(allowed))
   or v_draft->>'sourceVersion' is distinct from p_version or coalesce(v_draft->>'revision','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or (case when p_page='guided-tours' then jsonb_typeof(v_draft->'toursVisible') is distinct from 'boolean' else v_draft->'toursVisible' is distinct from 'null'::jsonb end)
  then raise exception 'existing presentation draft requires review'; end if;
  v_revision:=(v_draft->>'revision')::uuid;
 end if;
 if p_hero is null and p_expected is null and p_tours_visible is null then return v_draft; end if;
 if p_expected is distinct from v_revision then raise exception 'stale revision'; end if;
 if p_hero is null or not(p_hero=any(allowed)) or (p_page='guided-tours') is distinct from (p_tours_visible is not null) then raise exception 'invalid photo or visibility'; end if;
 v_next:=jsonb_build_object('hero',p_hero,'toursVisible',p_tours_visible,'sourceVersion',p_version,'revision',gen_random_uuid());
 if v_found then update public.mc_content set draft=v_next,updated_at=clock_timestamp() where slug=v_slug;
 else insert into public.mc_content(slug,draft) values(v_slug,v_next); end if;
 insert into public.mc_audit(staff_id,action,details) values(p_staff,'content.presentation.draft',jsonb_build_object('page',p_page,'revision',v_next->>'revision'));
 return v_next;
end $$;
revoke all on function public.mc_presentation_draft_review(text,uuid,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.mc_presentation_draft_review(text,uuid,text,uuid,text,boolean) to service_role;
