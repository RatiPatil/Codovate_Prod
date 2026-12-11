-- Fresh Codovate application data. Firebase Auth accounts are never copied.
-- JSONB preserves the existing field contracts and nested snapshots without losing types.
-- Use the authenticated application server. These private tables are NOT browser APIs.
CREATE SCHEMA IF NOT EXISTS codovate;
REVOKE ALL ON SCHEMA codovate FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS codovate.schema_migrations (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now());

-- Application collection: users
CREATE TABLE IF NOT EXISTS codovate.profiles (
  path text PRIMARY KEY CHECK (path ~ '^users/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.profiles FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS profiles_collection_idx ON codovate.profiles(collection_path);
CREATE INDEX IF NOT EXISTS profiles_data_idx ON codovate.profiles USING gin(data jsonb_path_ops);

-- Application collection: publicStats
CREATE TABLE IF NOT EXISTS codovate.public_stats (
  path text PRIMARY KEY CHECK (path ~ '^publicStats/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.public_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.public_stats FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS public_stats_collection_idx ON codovate.public_stats(collection_path);
CREATE INDEX IF NOT EXISTS public_stats_data_idx ON codovate.public_stats USING gin(data jsonb_path_ops);

-- Application collection: adminUsers
CREATE TABLE IF NOT EXISTS codovate.account_directory (
  path text PRIMARY KEY CHECK (path ~ '^adminUsers/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.account_directory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.account_directory FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS account_directory_collection_idx ON codovate.account_directory(collection_path);
CREATE INDEX IF NOT EXISTS account_directory_data_idx ON codovate.account_directory USING gin(data jsonb_path_ops);

-- Application collection: opportunities
CREATE TABLE IF NOT EXISTS codovate.opportunities (
  path text PRIMARY KEY CHECK (path ~ '^opportunities/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.opportunities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.opportunities FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS opportunities_collection_idx ON codovate.opportunities(collection_path);
CREATE INDEX IF NOT EXISTS opportunities_data_idx ON codovate.opportunities USING gin(data jsonb_path_ops);

-- Application collection: applications
CREATE TABLE IF NOT EXISTS codovate.applications (
  path text PRIMARY KEY CHECK (path ~ '^applications/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.applications FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS applications_collection_idx ON codovate.applications(collection_path);
CREATE INDEX IF NOT EXISTS applications_data_idx ON codovate.applications USING gin(data jsonb_path_ops);

-- Application collection: bookmarks
CREATE TABLE IF NOT EXISTS codovate.bookmarks (
  path text PRIMARY KEY CHECK (path ~ '^bookmarks/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.bookmarks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.bookmarks FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS bookmarks_collection_idx ON codovate.bookmarks(collection_path);
CREATE INDEX IF NOT EXISTS bookmarks_data_idx ON codovate.bookmarks USING gin(data jsonb_path_ops);

-- Application collection: careerTasks
CREATE TABLE IF NOT EXISTS codovate.career_tasks (
  path text PRIMARY KEY CHECK (path ~ '^careerTasks/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.career_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.career_tasks FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS career_tasks_collection_idx ON codovate.career_tasks(collection_path);
CREATE INDEX IF NOT EXISTS career_tasks_data_idx ON codovate.career_tasks USING gin(data jsonb_path_ops);

-- Application collection: resources
CREATE TABLE IF NOT EXISTS codovate.resources (
  path text PRIMARY KEY CHECK (path ~ '^resources/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.resources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.resources FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS resources_collection_idx ON codovate.resources(collection_path);
CREATE INDEX IF NOT EXISTS resources_data_idx ON codovate.resources USING gin(data jsonb_path_ops);

-- Application collection: projects
CREATE TABLE IF NOT EXISTS codovate.projects (
  path text PRIMARY KEY CHECK (path ~ '^projects/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.projects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.projects FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS projects_collection_idx ON codovate.projects(collection_path);
CREATE INDEX IF NOT EXISTS projects_data_idx ON codovate.projects USING gin(data jsonb_path_ops);

-- Application collection: teams
CREATE TABLE IF NOT EXISTS codovate.teams (
  path text PRIMARY KEY CHECK (path ~ '^teams/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.teams ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.teams FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS teams_collection_idx ON codovate.teams(collection_path);
CREATE INDEX IF NOT EXISTS teams_data_idx ON codovate.teams USING gin(data jsonb_path_ops);

-- Application collection: teamRequests
CREATE TABLE IF NOT EXISTS codovate.team_requests (
  path text PRIMARY KEY CHECK (path ~ '^teamRequests/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.team_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.team_requests FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS team_requests_collection_idx ON codovate.team_requests(collection_path);
CREATE INDEX IF NOT EXISTS team_requests_data_idx ON codovate.team_requests USING gin(data jsonb_path_ops);

-- Application collection: mentorSessions
CREATE TABLE IF NOT EXISTS codovate.mentor_sessions (
  path text PRIMARY KEY CHECK (path ~ '^mentorSessions/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.mentor_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.mentor_sessions FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS mentor_sessions_collection_idx ON codovate.mentor_sessions(collection_path);
CREATE INDEX IF NOT EXISTS mentor_sessions_data_idx ON codovate.mentor_sessions USING gin(data jsonb_path_ops);

-- Application collection: mentorBookings
CREATE TABLE IF NOT EXISTS codovate.mentor_bookings (
  path text PRIMARY KEY CHECK (path ~ '^mentorBookings/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.mentor_bookings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.mentor_bookings FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS mentor_bookings_collection_idx ON codovate.mentor_bookings(collection_path);
CREATE INDEX IF NOT EXISTS mentor_bookings_data_idx ON codovate.mentor_bookings USING gin(data jsonb_path_ops);

-- Application collection: mentorWorkspaces
CREATE TABLE IF NOT EXISTS codovate.mentor_workspaces (
  path text PRIMARY KEY CHECK (path ~ '^mentorWorkspaces/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.mentor_workspaces ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.mentor_workspaces FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS mentor_workspaces_collection_idx ON codovate.mentor_workspaces(collection_path);
CREATE INDEX IF NOT EXISTS mentor_workspaces_data_idx ON codovate.mentor_workspaces USING gin(data jsonb_path_ops);

-- Application collection: announcements
CREATE TABLE IF NOT EXISTS codovate.announcements (
  path text PRIMARY KEY CHECK (path ~ '^announcements/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.announcements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.announcements FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS announcements_collection_idx ON codovate.announcements(collection_path);
CREATE INDEX IF NOT EXISTS announcements_data_idx ON codovate.announcements USING gin(data jsonb_path_ops);

-- Application collection: notifications
CREATE TABLE IF NOT EXISTS codovate.notifications (
  path text PRIMARY KEY CHECK (path ~ '^notifications/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.notifications FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS notifications_collection_idx ON codovate.notifications(collection_path);
CREATE INDEX IF NOT EXISTS notifications_data_idx ON codovate.notifications USING gin(data jsonb_path_ops);

-- Application collection: placementContent
CREATE TABLE IF NOT EXISTS codovate.placement_content (
  path text PRIMARY KEY CHECK (path ~ '^placementContent/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.placement_content ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.placement_content FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS placement_content_collection_idx ON codovate.placement_content(collection_path);
CREATE INDEX IF NOT EXISTS placement_content_data_idx ON codovate.placement_content USING gin(data jsonb_path_ops);

-- Application collection: placementProgress
CREATE TABLE IF NOT EXISTS codovate.placement_progress (
  path text PRIMARY KEY CHECK (path ~ '^placementProgress/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.placement_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.placement_progress FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS placement_progress_collection_idx ON codovate.placement_progress(collection_path);
CREATE INDEX IF NOT EXISTS placement_progress_data_idx ON codovate.placement_progress USING gin(data jsonb_path_ops);

-- Application collection: discoveryPreferences
CREATE TABLE IF NOT EXISTS codovate.discovery_preferences (
  path text PRIMARY KEY CHECK (path ~ '^discoveryPreferences/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.discovery_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.discovery_preferences FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS discovery_preferences_collection_idx ON codovate.discovery_preferences(collection_path);
CREATE INDEX IF NOT EXISTS discovery_preferences_data_idx ON codovate.discovery_preferences USING gin(data jsonb_path_ops);

-- Application collection: memberProfiles
CREATE TABLE IF NOT EXISTS codovate.member_profiles (
  path text PRIMARY KEY CHECK (path ~ '^memberProfiles/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.member_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.member_profiles FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS member_profiles_collection_idx ON codovate.member_profiles(collection_path);
CREATE INDEX IF NOT EXISTS member_profiles_data_idx ON codovate.member_profiles USING gin(data jsonb_path_ops);

-- Application collection: connections
CREATE TABLE IF NOT EXISTS codovate.connections (
  path text PRIMARY KEY CHECK (path ~ '^connections/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.connections FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS connections_collection_idx ON codovate.connections(collection_path);
CREATE INDEX IF NOT EXISTS connections_data_idx ON codovate.connections USING gin(data jsonb_path_ops);

-- Application collection: conversations
CREATE TABLE IF NOT EXISTS codovate.conversations (
  path text PRIMARY KEY CHECK (path ~ '^conversations/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.conversations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.conversations FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS conversations_collection_idx ON codovate.conversations(collection_path);
CREATE INDEX IF NOT EXISTS conversations_data_idx ON codovate.conversations USING gin(data jsonb_path_ops);

-- Application collection: groupInvites
CREATE TABLE IF NOT EXISTS codovate.group_invites (
  path text PRIMARY KEY CHECK (path ~ '^groupInvites/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.group_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.group_invites FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS group_invites_collection_idx ON codovate.group_invites(collection_path);
CREATE INDEX IF NOT EXISTS group_invites_data_idx ON codovate.group_invites USING gin(data jsonb_path_ops);

-- Application collection: projectTeams
CREATE TABLE IF NOT EXISTS codovate.project_teams (
  path text PRIMARY KEY CHECK (path ~ '^projectTeams/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.project_teams ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.project_teams FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS project_teams_collection_idx ON codovate.project_teams(collection_path);
CREATE INDEX IF NOT EXISTS project_teams_data_idx ON codovate.project_teams USING gin(data jsonb_path_ops);

-- Application collection: teamListings
CREATE TABLE IF NOT EXISTS codovate.team_listings (
  path text PRIMARY KEY CHECK (path ~ '^teamListings/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.team_listings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.team_listings FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS team_listings_collection_idx ON codovate.team_listings(collection_path);
CREATE INDEX IF NOT EXISTS team_listings_data_idx ON codovate.team_listings USING gin(data jsonb_path_ops);

-- Application collection: projectTeamInvites
CREATE TABLE IF NOT EXISTS codovate.project_team_invites (
  path text PRIMARY KEY CHECK (path ~ '^projectTeamInvites/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.project_team_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.project_team_invites FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS project_team_invites_collection_idx ON codovate.project_team_invites(collection_path);
CREATE INDEX IF NOT EXISTS project_team_invites_data_idx ON codovate.project_team_invites USING gin(data jsonb_path_ops);

-- Application collection: projectTeamRequests
CREATE TABLE IF NOT EXISTS codovate.project_team_requests (
  path text PRIMARY KEY CHECK (path ~ '^projectTeamRequests/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.project_team_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.project_team_requests FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS project_team_requests_collection_idx ON codovate.project_team_requests(collection_path);
CREATE INDEX IF NOT EXISTS project_team_requests_data_idx ON codovate.project_team_requests USING gin(data jsonb_path_ops);

-- Application collection: studyFields
CREATE TABLE IF NOT EXISTS codovate.study_fields (
  path text PRIMARY KEY CHECK (path ~ '^studyFields/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.study_fields ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.study_fields FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS study_fields_collection_idx ON codovate.study_fields(collection_path);
CREATE INDEX IF NOT EXISTS study_fields_data_idx ON codovate.study_fields USING gin(data jsonb_path_ops);

-- Application collection: mobileSharing
CREATE TABLE IF NOT EXISTS codovate.mobile_sharing (
  path text PRIMARY KEY CHECK (path ~ '^mobileSharing/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.mobile_sharing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.mobile_sharing FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS mobile_sharing_collection_idx ON codovate.mobile_sharing(collection_path);
CREATE INDEX IF NOT EXISTS mobile_sharing_data_idx ON codovate.mobile_sharing USING gin(data jsonb_path_ops);

-- Application collection: projectLibrary
CREATE TABLE IF NOT EXISTS codovate.project_library (
  path text PRIMARY KEY CHECK (path ~ '^projectLibrary/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.project_library ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.project_library FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS project_library_collection_idx ON codovate.project_library(collection_path);
CREATE INDEX IF NOT EXISTS project_library_data_idx ON codovate.project_library USING gin(data jsonb_path_ops);

-- Application collection: jobEmployerProfiles
CREATE TABLE IF NOT EXISTS codovate.job_employer_profiles (
  path text PRIMARY KEY CHECK (path ~ '^jobEmployerProfiles/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.job_employer_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.job_employer_profiles FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS job_employer_profiles_collection_idx ON codovate.job_employer_profiles(collection_path);
CREATE INDEX IF NOT EXISTS job_employer_profiles_data_idx ON codovate.job_employer_profiles USING gin(data jsonb_path_ops);

-- Application collection: jobApplicantProfiles
CREATE TABLE IF NOT EXISTS codovate.job_applicant_profiles (
  path text PRIMARY KEY CHECK (path ~ '^jobApplicantProfiles/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.job_applicant_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.job_applicant_profiles FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS job_applicant_profiles_collection_idx ON codovate.job_applicant_profiles(collection_path);
CREATE INDEX IF NOT EXISTS job_applicant_profiles_data_idx ON codovate.job_applicant_profiles USING gin(data jsonb_path_ops);

-- Application collection: jobPosts
CREATE TABLE IF NOT EXISTS codovate.job_posts (
  path text PRIMARY KEY CHECK (path ~ '^jobPosts/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.job_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.job_posts FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS job_posts_collection_idx ON codovate.job_posts(collection_path);
CREATE INDEX IF NOT EXISTS job_posts_data_idx ON codovate.job_posts USING gin(data jsonb_path_ops);

-- Application collection: jobApplications
CREATE TABLE IF NOT EXISTS codovate.job_applications (
  path text PRIMARY KEY CHECK (path ~ '^jobApplications/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.job_applications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.job_applications FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS job_applications_collection_idx ON codovate.job_applications(collection_path);
CREATE INDEX IF NOT EXISTS job_applications_data_idx ON codovate.job_applications USING gin(data jsonb_path_ops);

-- Application collection: jobResumes
CREATE TABLE IF NOT EXISTS codovate.job_resumes (
  path text PRIMARY KEY CHECK (path ~ '^jobResumes/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.job_resumes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.job_resumes FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS job_resumes_collection_idx ON codovate.job_resumes(collection_path);
CREATE INDEX IF NOT EXISTS job_resumes_data_idx ON codovate.job_resumes USING gin(data jsonb_path_ops);

-- Application collection: jobUploadAssets
CREATE TABLE IF NOT EXISTS codovate.job_upload_assets (
  path text PRIMARY KEY CHECK (path ~ '^jobUploadAssets/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.job_upload_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.job_upload_assets FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS job_upload_assets_collection_idx ON codovate.job_upload_assets(collection_path);
CREATE INDEX IF NOT EXISTS job_upload_assets_data_idx ON codovate.job_upload_assets USING gin(data jsonb_path_ops);

-- Application collection: jobRateLimits
CREATE TABLE IF NOT EXISTS codovate.job_rate_limits (
  path text PRIMARY KEY CHECK (path ~ '^jobRateLimits/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.job_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.job_rate_limits FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS job_rate_limits_collection_idx ON codovate.job_rate_limits(collection_path);
CREATE INDEX IF NOT EXISTS job_rate_limits_data_idx ON codovate.job_rate_limits USING gin(data jsonb_path_ops);

-- Application collection: jobBookmarks
CREATE TABLE IF NOT EXISTS codovate.job_bookmarks (
  path text PRIMARY KEY CHECK (path ~ '^jobBookmarks/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.job_bookmarks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.job_bookmarks FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS job_bookmarks_collection_idx ON codovate.job_bookmarks(collection_path);
CREATE INDEX IF NOT EXISTS job_bookmarks_data_idx ON codovate.job_bookmarks USING gin(data jsonb_path_ops);

-- Application collection: teammateShortlists/*/members
CREATE TABLE IF NOT EXISTS codovate.teammate_shortlists (
  path text PRIMARY KEY CHECK (path ~ '^teammateShortlists/[^/]+/members/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.teammate_shortlists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.teammate_shortlists FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS teammate_shortlists_collection_idx ON codovate.teammate_shortlists(collection_path);
CREATE INDEX IF NOT EXISTS teammate_shortlists_data_idx ON codovate.teammate_shortlists USING gin(data jsonb_path_ops);

-- Application collection: discoveryDismissals/*/members
CREATE TABLE IF NOT EXISTS codovate.discovery_dismissals (
  path text PRIMARY KEY CHECK (path ~ '^discoveryDismissals/[^/]+/members/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.discovery_dismissals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.discovery_dismissals FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS discovery_dismissals_collection_idx ON codovate.discovery_dismissals(collection_path);
CREATE INDEX IF NOT EXISTS discovery_dismissals_data_idx ON codovate.discovery_dismissals USING gin(data jsonb_path_ops);

-- Application collection: conversations/*/messages
CREATE TABLE IF NOT EXISTS codovate.chat_messages (
  path text PRIMARY KEY CHECK (path ~ '^conversations/[^/]+/messages/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.chat_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.chat_messages FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS chat_messages_collection_idx ON codovate.chat_messages(collection_path);
CREATE INDEX IF NOT EXISTS chat_messages_data_idx ON codovate.chat_messages USING gin(data jsonb_path_ops);

-- Application collection: conversations/*/typing
CREATE TABLE IF NOT EXISTS codovate.conversation_typing (
  path text PRIMARY KEY CHECK (path ~ '^conversations/[^/]+/typing/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.conversation_typing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.conversation_typing FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS conversation_typing_collection_idx ON codovate.conversation_typing(collection_path);
CREATE INDEX IF NOT EXISTS conversation_typing_data_idx ON codovate.conversation_typing USING gin(data jsonb_path_ops);

-- Application collection: conversations/*/readReceipts
CREATE TABLE IF NOT EXISTS codovate.conversation_read_receipts (
  path text PRIMARY KEY CHECK (path ~ '^conversations/[^/]+/readReceipts/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.conversation_read_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.conversation_read_receipts FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS conversation_read_receipts_collection_idx ON codovate.conversation_read_receipts(collection_path);
CREATE INDEX IF NOT EXISTS conversation_read_receipts_data_idx ON codovate.conversation_read_receipts USING gin(data jsonb_path_ops);

-- Application collection: mentorBookings/*/messages
CREATE TABLE IF NOT EXISTS codovate.mentor_messages (
  path text PRIMARY KEY CHECK (path ~ '^mentorBookings/[^/]+/messages/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.mentor_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.mentor_messages FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS mentor_messages_collection_idx ON codovate.mentor_messages(collection_path);
CREATE INDEX IF NOT EXISTS mentor_messages_data_idx ON codovate.mentor_messages USING gin(data jsonb_path_ops);

-- Application collection: projectTeams/*/tasks
CREATE TABLE IF NOT EXISTS codovate.project_team_tasks (
  path text PRIMARY KEY CHECK (path ~ '^projectTeams/[^/]+/tasks/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.project_team_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.project_team_tasks FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS project_team_tasks_collection_idx ON codovate.project_team_tasks(collection_path);
CREATE INDEX IF NOT EXISTS project_team_tasks_data_idx ON codovate.project_team_tasks USING gin(data jsonb_path_ops);

-- Application collection: projectTeams/*/history
CREATE TABLE IF NOT EXISTS codovate.project_team_history (
  path text PRIMARY KEY CHECK (path ~ '^projectTeams/[^/]+/history/[^/]+$'),
  collection_path text NOT NULL,
  id text NOT NULL CHECK (length(id) BETWEEN 1 AND 300 AND position('/' in id)=0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (path = collection_path || '/' || id)
);
ALTER TABLE codovate.project_team_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON codovate.project_team_history FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS project_team_history_collection_idx ON codovate.project_team_history(collection_path);
CREATE INDEX IF NOT EXISTS project_team_history_data_idx ON codovate.project_team_history USING gin(data jsonb_path_ops);

-- Initial public counter counts Supabase profiles, not Firebase login accounts.
INSERT INTO codovate.public_stats(path,collection_path,id,data)
VALUES ('publicStats/community','publicStats','community',jsonb_build_object('registeredStudents',0,'updatedAt',jsonb_build_object('__codovateType','timestamp','milliseconds',floor(extract(epoch FROM now())*1000))))
ON CONFLICT(path) DO NOTHING;
