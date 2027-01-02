-- Disposable candidate only. Apply manifest + existing draft review SQL first.
-- These are separate from the actual guest site and existing mc_content.published.
create table public.mc_content_release_design_review (
 id uuid primary key default gen_random_uuid(),
 source_tree text not null check(source_tree ~ '^[0-9a-f]{40}$'),
 manifest_version text not null check(manifest_version ~ '^[0-9a-f]{64}$'),
 approved_by uuid not null references public.mc_staff(user_id),
 approved_at timestamptz not null,
 active boolean not null default true,
 active_release uuid,
 unique(source_tree,manifest_version)
);
create table public.mc_content_release_snapshot_review (
 id uuid primary key default gen_random_uuid(),
 design_id uuid not null references public.mc_content_release_design_review(id),
 created_by uuid not null references public.mc_staff(user_id),
 created_at timestamptz not null default clock_timestamp(),
 snapshot jsonb not null,
 unique(design_id,id)
);
alter table public.mc_content_release_design_review add constraint mc_content_release_active_review_fk
 foreign key(id,active_release) references public.mc_content_release_snapshot_review(design_id,id);
alter table public.mc_content_release_design_review enable row level security;
alter table public.mc_content_release_snapshot_review enable row level security;
revoke all on public.mc_content_release_design_review,public.mc_content_release_snapshot_review from public,anon,authenticated,service_role;
grant select on public.mc_content_release_design_review to service_role;
grant update(active_release) on public.mc_content_release_design_review to service_role;
grant select,insert on public.mc_content_release_snapshot_review to service_role;

-- Private attachment review is isolated from the live/published content fields.
create table public.mc_content_photo_attachment_review (
 design_id uuid not null references public.mc_content_release_design_review(id),
 slot text not null, revision uuid not null, draft_revision uuid not null, active_release uuid,
 asset jsonb not null, primary key(design_id,slot)
);
alter table public.mc_content_photo_attachment_review enable row level security;
revoke all on public.mc_content_photo_attachment_review from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.mc_content_photo_attachment_review to service_role;

create function public.mc_content_release_review(p_design uuid,p_staff uuid,p_action text,p_expected_current uuid,p_preview jsonb,p_target uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d public.mc_content_release_design_review%rowtype; m jsonb; s jsonb; l jsonb:='{}'; item record;
 role_name text; rev jsonb; values_only jsonb; assembled jsonb; target_snapshot jsonb; next_release uuid; title_text text; body_text text;
begin
 select role into role_name from public.mc_staff where user_id=p_staff and active and role in ('owner','manager') for share;
 if not found then raise exception 'staff permission required' using errcode='42501'; end if;
 if p_action not in ('preview','publish','rollback') or p_action is null then raise exception 'unknown release action'; end if;
 if p_action<>'preview' and role_name<>'owner' then raise exception 'owner release approval required' using errcode='42501'; end if;
 if p_action='preview' and (p_expected_current is not null or p_preview is not null or p_target is not null)
 or p_action='publish' and (p_preview is null or p_target is not null)
 then raise exception 'invalid release request'; end if;
 -- Serialize release actions, including preview, on the explicit design approval row.
 -- Approval can only be registered externally by a trusted admin; no seed exists.
 select * into d from public.mc_content_release_design_review where id=p_design and active for update;
 if not found then raise exception 'approved design required'; end if;
 perform 1 from public.mc_staff where user_id=d.approved_by and active and role='owner' for share;
 if not found then raise exception 'design approval no longer active'; end if;
 m:=public.mc_content_release_manifest_review();
 if d.manifest_version is distinct from m->>'version' then raise exception 'design manifest mismatch'; end if;
 if p_action<>'preview' and p_expected_current is distinct from d.active_release then raise exception 'stale release pointer'; end if;
 if p_action='publish' and exists(select 1 from public.mc_content_photo_attachment_review where design_id=p_design) then raise exception 'private photo attachments are not publishable; detach or complete approved promotion first'; end if;

 if p_action='rollback' then
  if d.active_release is null or p_target is not distinct from d.active_release then raise exception 'no previous release selected'; end if;
  if p_target is not null then
   select snapshot into target_snapshot from public.mc_content_release_snapshot_review where design_id=p_design and id=p_target;
   if not found or target_snapshot is distinct from p_preview then raise exception 'rollback snapshot mismatch'; end if;
  elsif p_preview is not null then raise exception 'original rollback requires null snapshot'; end if;
  update public.mc_content_release_design_review set active_release=p_target where id=p_design;
  insert into public.mc_audit(staff_id,action,details) values(p_staff,'content.release.review.rollback',jsonb_build_object('design',p_design,'previous',d.active_release,'active',p_target));
  return jsonb_build_object('designId',p_design,'activeRelease',p_target,'previousRelease',d.active_release,'reviewOnly',true);
 end if;

 -- Reuse exact scoped draft RPCs for deterministic locking and source version checks.
 -- This guards both existing and absent draft rows against concurrent writes through those RPCs.
 for item in select key,value from jsonb_each(m->'entries') order by key loop
  s:=item.value;
  if s->>'kind'='intro' then
   rev:=public.mc_intro_draft_review(s->>'page',p_staff,s->>'sourceVersion',null,null,null);
  elsif s->>'kind'='presentation' then
   rev:=public.mc_presentation_draft_review(s->>'page',p_staff,s->>'sourceVersion',null,null,null);
  elsif s->>'kind'='section' then
   rev:=public.mc_section_draft_review(substr(item.key,9),p_staff,s->>'sourceVersion',null,null,null,null);
  else raise exception 'invalid manifest scope'; end if;
  if rev is null then values_only:=s->'baseline';
  else
   if rev->>'sourceVersion' is distinct from s->>'sourceVersion' or jsonb_typeof(rev->'revision') is distinct from 'string'
    or rev->>'revision' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   then raise exception 'invalid release revision'; end if;
   values_only:=rev-'revision'-'sourceVersion';
  end if;
  -- Independently recheck text on read (older intro draft validation only checked types).
  if s->>'kind' in ('intro','section') then
   title_text:=case when s->>'kind'='intro' then values_only->>'headline' else values_only->>'title' end;
   body_text:=case when s->>'kind'='intro' then values_only->>'intro' else values_only->>'body' end;
   if title_text is null or body_text is null or char_length(title_text) not between 1 and 180 or char_length(body_text) not between 1 and 1200
    or title_text<>btrim(title_text) or body_text<>btrim(body_text) or title_text ~ '[<>[:cntrl:]]' or body_text ~ '[<>[:cntrl:]]'
   then raise exception 'unsafe release copy'; end if;
  end if;
  l:=l||jsonb_build_object(item.key,jsonb_build_object('revision',rev->'revision','sourceVersion',s->>'sourceVersion','values',values_only));
 end loop;
 assembled:=jsonb_build_object('designId',p_design,'sourceTree',d.source_tree,'manifestVersion',d.manifest_version,'currentRelease',d.active_release,'entries',l);
 if p_action='preview' then return assembled; end if;
 if p_preview is distinct from assembled then raise exception 'stale or altered preview'; end if;
 -- Do not duplicate snapshots when approving a no-change revision set.
 if d.active_release is not null then
  select snapshot->'entries' into target_snapshot from public.mc_content_release_snapshot_review where design_id=p_design and id=d.active_release;
  if not found then raise exception 'active snapshot missing'; end if;
  if l is not distinct from target_snapshot then raise exception 'no revised content to publish'; end if;
 end if;
 insert into public.mc_content_release_snapshot_review(design_id,created_by,snapshot) values(p_design,p_staff,assembled) returning id into next_release;
 update public.mc_content_release_design_review set active_release=next_release where id=p_design;
 insert into public.mc_audit(staff_id,action,details) values(p_staff,'content.release.review.publish',jsonb_build_object('design',p_design,'previous',d.active_release,'active',next_release));
 return jsonb_build_object('designId',p_design,'activeRelease',next_release,'previousRelease',d.active_release,'reviewOnly',true);
end $$;
revoke all on function public.mc_content_release_review(uuid,uuid,text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.mc_content_release_review(uuid,uuid,text,uuid,jsonb,uuid) to service_role;

-- Attach a private candidate only to a saved exact-source revision, never to published content.
create function public.mc_photo_attachment_review(p_design uuid,p_source text,p_staff uuid,p_slot text,p_action text,p_expected uuid,p_draft uuid,p_asset jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d public.mc_content_release_design_review%rowtype; a public.mc_content_photo_attachment_review%rowtype;
 m jsonb; slot_entry jsonb; v jsonb; dr uuid; v_key text; found_attachment boolean;
begin
 perform 1 from public.mc_staff where user_id=p_staff and active and role='owner' for share;
 if not found then raise exception 'owner required' using errcode='42501'; end if;
 select * into d from public.mc_content_release_design_review where id=p_design and active for update;
 if not found or d.source_tree is distinct from p_source then raise exception 'approved source required'; end if;
 perform 1 from public.mc_staff where user_id=d.approved_by and active and role='owner' for share;
 if not found then raise exception 'design approval no longer active'; end if;
 m:=public.mc_content_release_manifest_review();
 if d.manifest_version is distinct from m->>'version' then raise exception 'design manifest mismatch'; end if;
 v_key:=case when left(p_slot,6)='photo:' then 'presentation:'||substr(p_slot,7) else 'section:'||p_slot end;
 slot_entry:=m->'entries'->v_key;
 if slot_entry is null or jsonb_array_length(slot_entry->'photos')=0 then raise exception 'unknown photo location'; end if;
 if slot_entry->>'kind'='presentation' then
  v:=public.mc_presentation_draft_review(slot_entry->>'page',p_staff,slot_entry->>'sourceVersion',null,null,null);
 elsif slot_entry->>'kind'='section' then
  v:=public.mc_section_draft_review(p_slot,p_staff,slot_entry->>'sourceVersion',null,null,null,null);
 else raise exception 'unknown photo location'; end if;
 dr:=(v->>'revision')::uuid;
 select * into a from public.mc_content_photo_attachment_review where design_id=p_design and slot=p_slot for update;
 found_attachment:=found;
 if p_action='read' then
  if p_expected is not null or p_draft is not null or p_asset is not null then raise exception 'invalid read'; end if;
 elsif p_action='attach' then
  if p_expected is distinct from a.revision or dr is null or p_draft is distinct from dr then raise exception 'stale or missing saved draft'; end if;
  if jsonb_typeof(p_asset) is distinct from 'object' or not(p_asset ?& array['status','design','source','slot','alt','sha256','assetId','width','height','size'])
    or (select count(*) from jsonb_object_keys(p_asset))<>10 or p_asset->>'status' is distinct from 'staged-review-only'
    or p_asset->>'design' is distinct from p_design::text or p_asset->>'source' is distinct from p_source or p_asset->>'slot' is distinct from p_slot
    or coalesce(p_asset->>'assetId','') !~ '^[a-f0-9]{64}$' or coalesce(p_asset->>'sha256','') !~ '^[a-f0-9]{64}$'
    or coalesce(p_asset->>'alt','')='' or char_length(p_asset->>'alt') not between 3 and 180 or p_asset->>'alt' ~ '[<>[:cntrl:]]'
    or jsonb_typeof(p_asset->'width') is distinct from 'number' or jsonb_typeof(p_asset->'height') is distinct from 'number' or jsonb_typeof(p_asset->'size') is distinct from 'number'
    or coalesce(p_asset->>'width','') !~ '^[0-9]{1,4}$' or coalesce(p_asset->>'height','') !~ '^[0-9]{1,4}$' or coalesce(p_asset->>'size','') !~ '^[0-9]{1,7}$'
    or (p_asset->>'width')::int not between 1 and 1600 or (p_asset->>'height')::int not between 1 and 1600 or (p_asset->>'size')::int not between 1 and 1000000
  then raise exception 'invalid candidate'; end if;
  insert into public.mc_content_photo_attachment_review values(p_design,p_slot,gen_random_uuid(),dr,d.active_release,p_asset)
   on conflict(design_id,slot) do update set revision=excluded.revision,draft_revision=excluded.draft_revision,active_release=excluded.active_release,asset=excluded.asset returning * into a;
  found_attachment:=true;
  insert into public.mc_audit(staff_id,action,details) values(p_staff,'content.photo.attach.review',jsonb_build_object('slot',p_slot,'revision',a.revision,'assetId',p_asset->>'assetId'));
 elsif p_action='detach' then
  if not found_attachment or p_expected is distinct from a.revision or p_draft is not null or p_asset is not null then raise exception 'stale or missing attachment'; end if;
  delete from public.mc_content_photo_attachment_review where design_id=p_design and slot=p_slot;
  insert into public.mc_audit(staff_id,action,details) values(p_staff,'content.photo.detach.review',jsonb_build_object('slot',p_slot,'revision',a.revision));
  found_attachment:=false;
 else raise exception 'unknown action'; end if;
 return jsonb_build_object('slot',p_slot,'draftRevision',dr,'attachment',case when found_attachment then
  jsonb_build_object('revision',a.revision,'draftRevision',a.draft_revision,'asset',a.asset,'stale',dr is distinct from a.draft_revision or d.active_release is distinct from a.active_release)
  else null end);
end $$;
revoke all on function public.mc_photo_attachment_review(uuid,text,uuid,text,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mc_photo_attachment_review(uuid,text,uuid,text,text,uuid,uuid,jsonb) to service_role;
