// Explicit collection/path allowlist: no request value becomes an SQL identifier.
export const collections = {
  users: 'profiles', publicStats: 'public_stats', adminUsers: 'account_directory',
  opportunities: 'opportunities', applications: 'applications', bookmarks: 'bookmarks',
  careerTasks: 'career_tasks', resources: 'resources', projects: 'projects', teams: 'teams',
  teamRequests: 'team_requests', mentorSessions: 'mentor_sessions', mentorBookings: 'mentor_bookings',
  mentorWorkspaces: 'mentor_workspaces', announcements: 'announcements', notifications: 'notifications',
  placementContent: 'placement_content', placementProgress: 'placement_progress',
  discoveryPreferences: 'discovery_preferences', memberProfiles: 'member_profiles',
  connections: 'connections', conversations: 'conversations', groupInvites: 'group_invites',
  projectTeams: 'project_teams', teamListings: 'team_listings', projectTeamInvites: 'project_team_invites',
  projectTeamRequests: 'project_team_requests', studyFields: 'study_fields', mobileSharing: 'mobile_sharing',
  projectLibrary: 'project_library', jobEmployerProfiles: 'job_employer_profiles',
  jobApplicantProfiles: 'job_applicant_profiles', jobPosts: 'job_posts', jobApplications: 'job_applications',
  jobResumes: 'job_resumes', jobUploadAssets: 'job_upload_assets', jobRateLimits: 'job_rate_limits',
  jobBookmarks: 'job_bookmarks',
};
export const children = {
  'teammateShortlists/members': ['teammate_shortlists', 'teammateShortlists'],
  'discoveryDismissals/members': ['discovery_dismissals', 'discoveryDismissals'],
  'conversations/messages': ['chat_messages', 'chatMessages'],
  'conversations/typing': ['conversation_typing', 'conversationTyping'],
  'conversations/readReceipts': ['conversation_read_receipts', 'conversationReadReceipts'],
  'mentorBookings/messages': ['mentor_messages', 'mentorMessages'],
  'projectTeams/tasks': ['project_team_tasks', 'projectTeamTasks'],
  'projectTeams/history': ['project_team_history', 'projectTeamHistory'],
};
export function recordPath(path, collection = false) {
  if (typeof path !== 'string' || path.length > 700) throw Object.assign(new Error('Invalid record path.'), { code: 'invalid-argument' });
  const parts = path.split('/');
  if (parts.some(p => !p || p.length > 300 || /[\x00-\x1f]/.test(p) || ['__proto__','prototype','constructor','.','..'].includes(p)))
    throw Object.assign(new Error('Invalid record path.'), { code: 'invalid-argument' });
  const length = parts.length + (collection ? 1 : 0);
  let table, contract;
  if (length === 2) { table = collections[parts[0]]; contract = parts[0]; }
  if (length === 4) [table, contract] = children[`${parts[0]}/${parts[2]}`] || [];
  if (!table || !Object.hasOwn(collections, parts[0]) && length === 2)
    throw Object.assign(new Error('Unknown collection.'), { code: 'invalid-argument' });
  return { path, parts, table, contract, collectionPath: collection ? path : parts.slice(0,-1).join('/'), id: collection ? null : parts.at(-1) };
}
export const tableNames = [...Object.values(collections), ...Object.values(children).map(v => v[0])];
