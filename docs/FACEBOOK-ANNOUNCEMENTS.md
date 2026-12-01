# School Facebook announcements

The portal checks the AsuncionNationalHighSchool Facebook Page every 15 minutes. It imports new public posts as school-wide announcements for the active school year. The original Facebook link is available for photos, videos, and the complete post. Archived announcements stay archived on retries. Changes and deletions on Facebook after import require a portal administrator to update or archive the portal copy.

## Connect the Page

1. A school Page manager authorizes the school's Meta app to read the Page's published posts and obtains a Page access token for that Page. Use Meta's [Page access token instructions](https://developers.facebook.com/docs/pages-api/getting-started/) and [published posts requirements](https://developers.facebook.com/docs/graph-api/reference/page/published_posts/).
2. In the portal project's [Supabase Vault](https://supabase.com/dashboard/project/faucehxeqlshuysuftoc/integrations/vault/secrets), create a secret named `school_facebook_page_token` and paste the Page token as its value. Keep the token out of chat, source control, URLs, and browser code.
3. The next scheduled check verifies the Page username. Import begins at the time the secret was first created. Check the job named `school-facebook-announcements` in Supabase Cron for failures. For expired or revoked credentials, update the existing Vault secret.

For a live check, publish a public school Page post after connecting and confirm that it appears in Announcements after the next check. The importer requires positive public visibility, Page authorship, and published status. It ignores audience-targeted posts and imports text with a link for media-only posts.
