import { readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { isDeepStrictEqual as equal } from 'node:util';
import { recordPath } from './registry.mjs';
import { DataError } from './store.mjs';
const contracts = JSON.parse(readFileSync(new URL('./contracts.json', import.meta.url)));
const ajv = new Ajv({ strict: false, allErrors: false });
addFormats(ajv);
ajv.addSchema(contracts);
const validators = new Map();
const own = (actor, uid) => !!actor?.uid && actor.uid === uid;
const party = (actor, d) => !!actor?.uid && !!d && [d.fromId,d.toId].includes(actor.uid);
const participant = (actor, b) => !!actor?.uid && !!b && (own(actor,b.studentId) || own(actor,b.mentorUid) || actor.admin === true);
const subset = (a, b) => a.every(v => b.includes(v));
const changed = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !equal(a[k],b[k]));
const only = (a,b,keys) => subset(changed(a,b),keys);
const assert = condition => { if (!condition) throw new DataError('permission-denied','This change is not allowed for your account.'); };
const at = (v, now) => v instanceof Date && v.getTime() === now.getTime();
const projection = (d, keys) => Object.fromEntries(keys.map(k => [k,d[k]]));
const teamKeys = ['ownerId','title','description','requiredSkills','capacity','recruitment','lifecycle','members','roles','version'];
const listing = (id,d) => ({ teamId:id, ...projection(d,['ownerId','title','description','requiredSkills','capacity','recruitment','lifecycle','version','updatedAt']), memberCount:d.members.length });

export function validateContract(contract, data) {
  if (contract === 'studyFields') {
    assert(Object.keys(data).length===2 && typeof data.enabled==='boolean' && typeof data.code==='string' && data.code.length>=3 && data.code.length<=180); return;
  }
  if (!contracts.$defs[contract]) throw new DataError('invalid-argument','Unknown record type.');
  if (!validators.has(contract)) validators.set(contract,ajv.getSchema(`${contracts.$id}#/$defs/${contract}`));
  // Date values are JSON-schema date-time strings; the policy separately requires
  // actual server-resolved timestamps for audit/creation fields.
  if (!validators.get(contract)(JSON.parse(JSON.stringify(data)))) throw new DataError('invalid-argument','Review the record fields and try again.');
}
export function policyContext(tx, actor, after = new Map(), now = new Date()) {
  const cache = new Map();
  const get = async path => {
    if (!cache.has(path)) cache.set(path, tx.get({path}).then(s=>s.data()));
    return cache.get(path);
  };
  const next = path => after.has(path) ? after.get(path) : get(path);
  const member = async id => !!actor?.uid && (await get(`projectTeams/${id}`))?.members?.includes(actor.uid);
  const chat = async id => {
    if (!actor?.uid) return false;
    const c = await get(`conversations/${id}`);
    if (!c) return false;
    if (c.kind === 'team') return member(c.teamId);
    if (!c.members?.includes(actor.uid)) return false;
    return c.kind === 'group' || c.kind === 'direct' && (await get(`connections/${c.connectionId}`))?.status === 'accepted';
  };
  const writable = async id => {
    if (!await chat(id)) return false;
    const c = await get(`conversations/${id}`);
    return c.kind === 'direct' || c.kind === 'group' && c.status === 'active' || c.kind === 'team' && (await get(`projectTeams/${c.teamId}`))?.lifecycle === 'active';
  };
  return { actor, get, next, member, chat, writable, now };
}
export async function canRead(ctx, path, data, list = false) {
  const { parts:p } = recordPath(path), [collection,id,child] = p;
  const {actor:a,get,member,chat} = ctx;
  const uid=a?.uid, admin=a?.admin===true;
  if (p.length===4) {
    if (['teammateShortlists','discoveryDismissals'].includes(collection)) return own(a,id);
    if (collection==='conversations') return chat(id);
    if (collection==='projectTeams') return member(id);
    if (collection==='mentorBookings') return participant(a,await get(`mentorBookings/${id}`));
    return false;
  }
  if (collection==='publicStats') return id==='community';
  if (collection==='users') return own(a,id);
  if (collection==='adminUsers') return !!uid && (admin || own(a,id));
  if (['opportunities','resources','announcements','mentorSessions'].includes(collection)) return admin || data?.status==='published';
  if (collection==='projectLibrary') return true;
  if (collection==='placementContent') return !!uid && (admin || data?.status==='published');
  if (collection==='studyFields' || collection==='memberProfiles') return !!uid;
  if (['discoveryPreferences','jobEmployerProfiles','jobApplicantProfiles'].includes(collection)) return own(a,id) || collection.startsWith('job') && admin;
  if (collection==='mobileSharing') {
    if (own(a,id)) return true;
    if (!uid || list || !data) return false;
    const [forward,reverse,profile] = await Promise.all([get(`connections/${uid}_${id}`),get(`connections/${id}_${uid}`),get(`users/${id}`)]);
    return data.mobile===profile?.mobile && forward?.status!=='blocked' && reverse?.status!=='blocked' && (data.visibility==='everyone' || data.visibility==='connections' && [forward?.status,reverse?.status].includes('accepted'));
  }
  if (collection==='projects') return data?.visibility==='public' && data?.moderation==='visible' || !!uid && (own(a,data?.studentId)||admin);
  if (collection==='teams') return !!uid && (data?.status!=='hidden'||own(a,data?.studentId)||admin);
  if (collection==='connections') return !!uid && (!data && !list || party(a,data));
  if (collection==='conversations') {
    if (!uid) return false;
    if (!data) return !list && id.startsWith('dm_');
    if (data.kind==='group') return data.members.includes(uid) || !list && (await get(`groupInvites/${id}_${uid}`))?.status==='pending';
    return !list && chat(id);
  }
  if (collection==='projectTeams') return !!uid && (await member(id) || !list && (await get(`projectTeamInvites/${id}_${uid}`))?.status==='pending');
  if (collection==='teamListings') return !!uid && (data?.lifecycle==='active'||own(a,data?.ownerId));
  if (collection==='mentorBookings') return !!uid && (!data&&!list || participant(a,data));
  if (collection==='mentorWorkspaces') return !list && participant(a,await get(`mentorBookings/${id}`));
  if (['teamRequests','projectTeamInvites','projectTeamRequests','groupInvites'].includes(collection)) return !!uid && (!data&&!list || own(a,data?.studentId)||own(a,data?.ownerId)||collection==='teamRequests'&&admin);
  if (['applications','careerTasks','notifications','placementProgress','bookmarks'].includes(collection)) return !!uid && (!data&&!list && (['applications','placementProgress','bookmarks'].includes(collection)?id.startsWith(uid+'_'):true) || own(a,data?.studentId) || admin&& !['placementProgress','bookmarks'].includes(collection));
  if (collection==='jobPosts') return data?.status==='published' || !!uid && (own(a,data?.ownerId)||admin);
  if (collection==='jobApplications') return !!uid && (own(a,data?.applicantId)||own(a,data?.employerId)||admin);
  if (collection==='jobResumes') return !!uid && (own(a,data?.ownerId)||admin);
  if (collection==='jobBookmarks') return !!uid && (!list&&id.startsWith(uid+'_')||own(a,data?.applicantId));
  return false;
}

async function validPhoto(ctx,url) {
  if (!url || /^https:\/\/(lh3\.googleusercontent\.com|avatars\.githubusercontent\.com)\//.test(url)) return true;
  const profile=await ctx.get(`users/${ctx.actor.uid}`);
  if (profile?.photoUrl!==url || !profile.photoAssetId) return false;
  const asset=await ctx.get(`jobUploadAssets/${profile.photoAssetId}`);
  return asset?.ownerId===ctx.actor.uid && asset.kind==='profileAvatar' && asset.url===url;
}
export async function authorizeWrite(ctx,path,before,after) {
  const {parts:p,contract} = recordPath(path), [c,id,child,childId]=p;
  const {actor:a,get,next,member,chat,writable,now}=ctx, uid=a?.uid, admin=a?.admin===true;
  assert(uid);
  // Upload bindings, private PDFs and job writes go through validated server commands.
  assert(!c.startsWith('job'));
  const creating=!before, deleting=after===undefined;
  if (!deleting) {
    validateContract(contract,after);
    if (Object.hasOwn(after,'updatedAt')) assert(at(after.updatedAt,now));
    if (Object.hasOwn(after,'createdAt')) assert(creating?at(after.createdAt,now):equal(after.createdAt,before.createdAt));
  }
  if (p.length===4) {
    if (['teammateShortlists','discoveryDismissals'].includes(c)) {
      const field=c==='teammateShortlists'?'saved':'dismissed';
      assert(own(a,id) && !deleting && childId!==uid && after.studentId===uid && after.peerId===childId);
      if (before) assert(only(before,after,[field,'updatedAt']));
      if (c==='teammateShortlists' && after.saved) assert(await get(`memberProfiles/${childId}`));
      return;
    }
    if (c==='conversations') {
      assert(await chat(id));
      if (child==='typing') { assert(own(a,childId) && (deleting || after.uid===uid && (!after.active||await writable(id)))); return; }
      assert(!deleting);
      if (child==='readReceipts') { assert(own(a,childId)&&after.uid===uid&&at(after.lastReadAt,now)&&await get(`conversations/${id}/messages/${after.lastMessageId}`)); return; }
      assert(creating&&after.senderId===uid&&await writable(id)&&after.senderName===(await get(`users/${uid}`))?.name&&after.text.trim()); return;
    }
    if (c==='mentorBookings') {
      const b=await get(`mentorBookings/${id}`);
      assert(creating&&!deleting&&participant(a,b)&&b.status==='confirmed'&&after.senderId===uid&&after.text.trim());
      assert(after.senderRole===(own(a,b.studentId)?'student':own(a,b.mentorUid)?'mentor':'coordinator')); return;
    }
    if (c==='projectTeams') {
      if (child==='history') {
        const team=await next(`projectTeams/${id}`);
        assert(creating&&!deleting&&team?.historyId===childId&&after.teamId===id&&after.actorId===uid&&equal(after.snapshot,projection(team,teamKeys))); return;
      }
      const team=await get(`projectTeams/${id}`);
      assert(await member(id)&&team.lifecycle==='active');
      const leader=own(a,team.ownerId);
      if (deleting) { assert(leader||own(a,before?.createdBy)); return; }
      assert(!after.assigneeId || team.members.includes(after.assigneeId));
      if (creating) assert(after.createdBy===uid&&after.status==='todo');
      else assert(after.createdBy===before.createdBy&&(only(before,after,['status','updatedAt'])||leader||own(a,before.createdBy)));
      return;
    }
    assert(false);
  }
  if (c==='users') {
    assert(own(a,id)&&!deleting);
    const protectedFields=['photoAssetId','photoUrl','bannerAssetId','bannerUrl','mediaVersion','resumeId','resumeProvider','resumeVersion','accountStatus','importSource','skillSuggestionsSource','importAssignedDefaults'];
    assert(!changed(before,after).some(k=>protectedFields.includes(k)));
    assert(after.email===(before?.email ?? a.email ?? ''));
    assert(!after.resumePath || after.resumePath===`resumes/${uid}/resume.pdf`);
    if (before?.resumeProvider) assert(only(projection(before,['resumePath','resumeUrl']),projection(after,['resumePath','resumeUrl']),[]));
    if (after.teammateCard) assert(await validPhoto(ctx,after.teammateCard.photoUrl));
    const o=after.onboarding, old=before?.onboarding;
    if (o) {
      assert(equal(o.startedAt,after.createdAt));
      if (old?.status==='completed') assert(equal(old,o));
      if (creating) assert(o.status==='in-progress');
      if (old) assert(old.version===o.version&&equal(old.startedAt,o.startedAt));
      if (o.status==='completed') {
        const pref=after.careerPreferences||{}, n=after.nameParts||{};
        assert(o.step===4&&(old?.status==='completed'||at(o.completedAt,now))&&after.name===`${n.first} ${n.middle} ${n.last}`&&after.name===after.name.toUpperCase()&&/\S+ \S+/.test(after.name));
        assert(after.college&&after.degree&&after.program&&after.graduationYear&&after.city&&after.bio.length>=20&&/^\+91[6-9][0-9]{9}$/.test(after.mobile||''));
        assert(pref.yearOfStudy&&pref.desiredRole&&pref.domain&&pref.experience&&pref.goals?.length&&pref.seeking?.length&&(after.skills.length||pref.justStarting));
      }
    }
    return;
  }
  if (c==='adminUsers') {
    const profile=await next(`users/${id}`);
    assert(own(a,id)&&!deleting&&after.uid===id&&after.fullName===profile?.name&&equal(after.joinedAt,profile.createdAt));return;
  }
  if (c==='publicStats') {
    const profile=await get(`users/${uid}`), later=await next(`users/${uid}`);
    assert(id==='community'&&!creating&&!deleting&&!profile&&later&&after.registeredStudents===before.registeredStudents+1&&at(later.createdAt,now));return;
  }
  if (['opportunities','resources','announcements','mentorSessions','placementContent','projectLibrary','studyFields'].includes(c)) {
    assert(admin);
    if (deleting) { assert(['resources','projectLibrary'].includes(c));return; }
    if (creating&&'createdBy' in after) assert(after.createdBy===uid);
    if (before&&'createdBy' in before) assert(after.createdBy===before.createdBy);
    if (c==='opportunities'&&creating) assert(after.closesAt>now);
    if (c==='mentorSessions') {
      if (before) assert(only(before,after,['description','status','updatedAt']));
      if (creating||after.status==='published'&&before?.status!=='published') assert(after.startsAt>now);
      if (after.mentorUid) assert(await get(`users/${after.mentorUid}`));
    }
    if (c==='placementContent') {
      if (before) assert(only(before,after,['title','summary','body','sourceUrl','status','updatedAt','sourceNote','minutes','level','practice']));
      if (after.parentId) { const parent=await get(`placementContent/${after.parentId}`);assert(after.parentId!==id&&parent?.kind==='folder'&&parent.sectionId===after.sectionId); }
    }
    return;
  }
  if (c==='applications') {
    if (before) { assert(admin&&!deleting&&only(before,after,['status','updatedAt']));return; }
    assert(!deleting);
    const [profile,item]=await Promise.all([get(`users/${uid}`),get(`opportunities/${after.opportunityId}`)]);
    assert(after.studentId===uid&&id===`${uid}_${after.opportunityId}`&&after.status==='submitted'&&item?.status==='published'&&item.closesAt>now);
    assert(after.studentName===profile?.name&&profile?.name&&after.college===profile.college&&profile.college&&after.opportunityTitle===item.title&&after.organization===item.organization);
    assert(!after.resumeId&&after.resumePath===profile.resumePath&&(after.resumeUrl||'')===(profile.resumeUrl||'')&&(after.resumePath||after.resumeUrl));return;
  }
  if (c==='bookmarks') {
    if (deleting) {assert(own(a,before?.studentId));return;}
    assert(creating&&after.studentId===uid&&id===`${uid}_${after.opportunityId}`);
    if (!after.source) {const item=await get(`opportunities/${after.opportunityId}`);assert(item?.status==='published'&&equal(projection(item,['title','organization','type']),projection(after,['title','organization','type'])));}return;
  }
  if (c==='careerTasks') {
    assert(own(a,(before||after)?.studentId)||admin);
    if (!deleting&&creating) assert(after.studentId===uid&&after.status==='todo');
    if (before&&!deleting) assert(after.studentId===before.studentId);return;
  }
  if (['projects','teams'].includes(c)) {
    if (deleting) { assert(c==='projects'&&(own(a,before.studentId)||admin));return; }
    if (creating) assert(after.studentId===uid&&after.studentName===(await get(`users/${uid}`))?.name&&(c==='projects'?after.moderation==='visible':['open','closed'].includes(after.status)));
    else {
      assert(after.studentId===before.studentId&&after.studentName===before.studentName);
      assert(admin||own(a,before.studentId)&&(c==='projects'?before.moderation==='visible'&&after.moderation===before.moderation:before.status!=='hidden'&&after.status!=='hidden'));
    }return;
  }
  if (c==='teamRequests') {
    assert(!deleting);
    if (creating) {
      const team=await get(`teams/${after.teamId}`);
      assert(after.studentId===uid&&id===`${uid}_${after.teamId}`&&after.studentName===(await get(`users/${uid}`))?.name&&team?.status==='open'&&after.ownerId===team.studentId&&after.ownerId!==uid&&after.teamTitle===team.title&&after.status==='pending');
    } else assert(only(before,after,['status','updatedAt'])&&(own(a,before.studentId)&&['pending','accepted'].includes(before.status)&&after.status==='withdrawn'||(own(a,before.ownerId)||admin)&&before.status==='pending'&&['accepted','declined'].includes(after.status)));
    return;
  }
  if (c==='notifications') {
    assert(!deleting);
    if (creating) assert(admin&&after.createdBy===uid&&!after.read&&await get(`users/${after.studentId}`));
    else assert(own(a,before.studentId)&&only(before,after,['read','updatedAt']));return;
  }
  if (c==='placementProgress') { assert(!deleting&&after.studentId===uid&&id===`${uid}_${after.lessonId}`&&after.practiceScore<=after.practiceTotal);return; }
  if (c==='discoveryPreferences') {
    assert(own(a,id)&&!deleting&&after.uid===id&&await validPhoto(ctx,after.details.photoUrl));
    const card=await next(`memberProfiles/${uid}`);
    if ('discoverable' in after) assert(after.discoverable===!!card);
    if (card) assert(after.shareDetails?equal(card.details,after.details):!card.details);return;
  }
  if (c==='memberProfiles') {
    assert(own(a,id)); if (deleting) return;
    const [profile,pref]=await Promise.all([next(`users/${uid}`),next(`discoveryPreferences/${uid}`)]);
    assert(after.uid===uid&&after.name===profile?.name&&equal(after.skills,profile.skills)&&pref?.discoverable!==false);
    if (after.details) assert(pref?.shareDetails===true&&equal(after.details,pref.details)&&await validPhoto(ctx,after.details.photoUrl));
    assert(equal(after.importDefaults,before?.importDefaults));
    if (after.suggestedSkills) assert(profile.importSource==='student_workbook_v1'&&equal(after.suggestedSkills,profile.suggestedSkills));return;
  }
  if (c==='connections') {
    assert(!deleting);
    if (creating) {
      assert(after.fromId===uid&&after.toId!==uid&&id===`${uid}_${after.toId}`&&after.status==='pending'&&after.blockedBy==='');
      assert(await get(`memberProfiles/${uid}`)&&await get(`memberProfiles/${after.toId}`)&&!await next(`connections/${after.toId}_${uid}`));return;
    }
    assert(party(a,before)&&only(before,after,['status','blockedBy','updatedAt']));
    if (['pending','accepted'].includes(before.status)&&after.status==='blocked') {assert(after.blockedBy===uid);return;}
    if (before.status==='blocked') {assert(before.blockedBy===uid&&after.status==='declined'&&!after.blockedBy);return;}
    assert(!before.blockedBy&&!after.blockedBy);
    assert(own(a,before.toId)&&before.status==='pending'&&['accepted','declined'].includes(after.status)||own(a,before.fromId)&&(['pending','accepted'].includes(before.status)&&after.status==='withdrawn'||['declined','withdrawn'].includes(before.status)&&after.status==='pending'&&await get(`memberProfiles/${before.toId}`)&&await get(`memberProfiles/${uid}`)));return;
  }
  if (c==='conversations') {
    assert(!deleting);
    if (creating) {
      if (after.kind==='team') {const team=await next(`projectTeams/${id}`);assert(after.teamId===id&&team?.ownerId===uid&&at(team.createdAt,now));return;}
      if (after.kind==='direct') {const conn=await get(`connections/${after.connectionId}`);assert(id===`dm_${after.connectionId}`&&party(a,conn)&&conn.status==='accepted'&&equal(after.members,[conn.fromId,conn.toId]));return;}
      assert(after.ownerId===uid&&equal(after.members,[uid])&&after.status==='active');return;
    }
    assert(before.kind==='group'&&only(before,after,['members','status','updatedAt'])&&after.members.includes(after.ownerId));
    if (own(a,before.ownerId)) { assert(subset(after.members,before.members));return; }
    assert(after.status===before.status);
    const removed=before.members.filter(x=>!after.members.includes(x)), added=after.members.filter(x=>!before.members.includes(x));
    assert(equal(removed,[uid])&&added.length===0&&uid!==before.ownerId||equal(added,[uid])&&removed.length===0&&before.status==='active'&&(await get(`groupInvites/${id}_${uid}`))?.status==='pending'&&(await next(`groupInvites/${id}_${uid}`))?.status==='accepted');return;
  }
  if (c==='groupInvites') {
    assert(!deleting);
    const d=before||after, group=await get(`conversations/${d.groupId}`), owner=own(a,group?.ownerId);
    if (creating) assert(owner&&after.ownerId===uid&&after.studentId!==uid&&id===`${after.groupId}_${after.studentId}`&&group?.kind==='group'&&group.status==='active'&&!group.members.includes(after.studentId)&&after.status==='pending'&&await get(`memberProfiles/${after.studentId}`));
    else {
      assert(only(before,after,['status','updatedAt']));
      const joined=await next(`conversations/${d.groupId}`);
      assert(own(a,before.studentId)&&before.status==='pending'&&(after.status==='declined'||after.status==='accepted'&&joined?.status==='active'&&joined.members.includes(uid))||owner&&(before.status==='pending'&&after.status==='revoked'||after.status==='pending'&&group.status==='active'&&!group.members.includes(before.studentId)));
    }return;
  }
  if (c==='projectTeams') {
    assert(!deleting&&after.members.length<=after.capacity&&after.members.includes(after.ownerId)&&equal(Object.keys(after.roles).sort(),[...after.members].sort()));
    assert(after.roles[after.ownerId]==='leader'&&Object.values(after.roles).filter(x=>x==='leader').length===1&&(after.lifecycle==='active'||after.recruitment==='closed'));
    const [history,publicTeam]=await Promise.all([next(`projectTeams/${id}/history/${after.historyId}`),next(`teamListings/${id}`)]);
    assert(history?.actorId===uid&&history.teamId===id&&at(history.createdAt,now)&&equal(history.snapshot,projection(after,teamKeys))&&equal(publicTeam,listing(id,after)));
    if (creating) {assert(after.ownerId===uid&&equal(after.members,[uid])&&after.version===1&&after.lifecycle==='active'&&(await next(`conversations/${id}`))?.kind==='team');return;}
    assert(after.ownerId===before.ownerId&&after.version===before.version+1&&after.historyId!==before.historyId);
    if (own(a,before.ownerId)&&subset(after.members,before.members)) return;
    assert(only(before,after,['members','roles','version','historyId','updatedAt']));
    const removed=before.members.filter(x=>!after.members.includes(x)), added=after.members.filter(x=>!before.members.includes(x));
    if (equal(removed,[uid])&&added.length===0&&uid!==before.ownerId) {assert(equal(after.roles,Object.fromEntries(Object.entries(before.roles).filter(([k])=>k!==uid))));return;}
    assert(removed.length===0&&added.length===1&&before.lifecycle==='active'&&before.recruitment!=='closed'&&equal(after.roles,{...before.roles,[added[0]]:'member'}));
    const entry=own(a,before.ownerId)?`projectTeamRequests/${id}_${added[0]}`:`projectTeamInvites/${id}_${uid}`;
    assert((own(a,before.ownerId)||added[0]===uid)&&(await get(entry))?.status==='pending'&&(await next(entry))?.status==='accepted');return;
  }
  if (c==='teamListings') {const team=await next(`projectTeams/${id}`);assert(!deleting&&team&&equal(after,listing(id,team))&&at(team.updatedAt,now));return;}
  if (['projectTeamInvites','projectTeamRequests'].includes(c)) {
    assert(!deleting);
    const d=before||after, team=await get(`projectTeams/${d.teamId}`), later=await next(`projectTeams/${d.teamId}`), invite=c==='projectTeamInvites';
    const available=team?.lifecycle==='active'&&team.recruitment!=='closed'&&team.members.length<team.capacity;
    if (creating) assert(available&&after.ownerId===team.ownerId&&after.studentId!==after.ownerId&&id===`${after.teamId}_${after.studentId}`&&after.status==='pending'&&!team.members.includes(after.studentId)&&await get(`memberProfiles/${after.studentId}`)&&(invite?own(a,after.ownerId):own(a,after.studentId)));
    else {
      assert(only(before,after,invite?['status','updatedAt']:['status','note','updatedAt']));
      const owner=own(a,before.ownerId), student=own(a,before.studentId);
      if (after.status==='accepted') assert(before.status==='pending'&&(invite?student:owner)&&later?.members.includes(before.studentId));
      else if (after.status==='pending') assert(available&&!team.members.includes(before.studentId)&&(invite?owner:student&&['declined','withdrawn'].includes(before.status)));
      else assert(before.status==='pending'&&(invite?student&&after.status==='declined'||owner&&after.status==='revoked':student&&after.status==='withdrawn'||owner&&after.status==='declined'));
      if (owner&&!invite) assert(after.note===before.note);
    }return;
  }
  if (c==='mobileSharing') {
    assert(own(a,id)); if (deleting) return;
    assert(after.uid===uid&&after.mobile===(await next(`users/${uid}`))?.mobile);return;
  }
  if (c==='mentorBookings') {
    assert(!deleting);
    if (creating) {
      const [session,profile]=await Promise.all([get(`mentorSessions/${after.sessionId}`),get(`users/${uid}`)]);
      assert(after.studentId===uid&&after.studentName===profile?.name&&id===`${uid}_${after.sessionId}`&&after.status==='pending'&&!after.meetingUrl&&session?.status==='published'&&session.startsAt>now);
      assert(after.sessionTitle===session.title&&equal(projection(after,['mentorName','startsAt','durationMinutes','format','location']),projection(session,['mentorName','startsAt','durationMinutes','format','location']))&&(after.mentorUid||'')===(session.mentorUid||''));return;
    }
    if (own(a,before.studentId)&&only(before,after,['status','updatedAt'])) {assert(['pending','confirmed'].includes(before.status)&&after.status==='cancelled');return;}
    assert(admin);
    if (only(before,after,['mentorUid','updatedAt'])) {assert(before.mentorUid&&!after.mentorUid);return;}
    assert(only(before,after,['status','meetingUrl','updatedAt'])&&(before.status==='pending'&&['confirmed','declined','cancelled'].includes(after.status)||before.status==='confirmed'&&['completed','cancelled'].includes(after.status)));
    if (after.status==='confirmed') assert(before.startsAt>now&&(before.format!=='Online'||after.meetingUrl));
    if (after.status==='completed') assert(before.startsAt.getTime()+before.durationMinutes*60000<=now.getTime());return;
  }
  if (c==='mentorWorkspaces') {
    assert(!deleting);
    const booking=await get(`mentorBookings/${id}`), student=own(a,booking?.studentId), mentor=admin||own(a,booking?.mentorUid);
    assert(booking&&after.bookingId===id&&after.studentId===booking.studentId&&after.completedActions.every(i=>i<after.plan.actions.length));
    assert((after.plan.actions.length===0)===(after.plan.summary==='')&&(after.rating===0?after.reflection==='':!!after.reflection));
    if (creating) {
      assert(after.completedActions.length===0);
      assert(student&&['pending','confirmed','completed'].includes(booking.status)&&equal(after.plan,{summary:'',actions:[]})&&(booking.status==='completed'||after.rating===0&&!after.reflection)||mentor&&['confirmed','completed'].includes(booking.status)&&equal(after.preparation,{goal:'',context:'',artifactUrl:''})&&after.rating===0&&!after.reflection);
    } else assert(student&&['pending','confirmed','completed'].includes(booking.status)&&only(before,after,['preparation','completedActions','rating','reflection','updatedAt'])&&(booking.status==='completed'||only(before,after,['preparation','completedActions','updatedAt']))||mentor&&['confirmed','completed'].includes(booking.status)&&only(before,after,['plan','completedActions','updatedAt'])&&after.completedActions.length===0);
    return;
  }
  assert(false);
}
