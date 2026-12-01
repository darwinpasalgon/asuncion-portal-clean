# ANHS Classwork and Google Drive

Classwork is available under Teaching & Learning (personnel) and My Learning (students). Only subject teachers, their assigned co-teachers, enrolled learners and the super administrator can access the relevant class records. Existing LRN/personnel sign-in remains in use.

## Available workflow

- Assignments, questions, quizzes and learning materials, organized by subject, section and topic.
- Drafts, immediate publishing, scheduled publishing, Philippine-time deadlines and archiving.
- Learner responses, saved drafts, turn in, unsubmit, resubmit and private teacher comments.
- Teacher roster, late/missing status, review, points, returned feedback and CSV export.
- Optional multiple-choice answer keys suggest a score for the teacher. Answer keys and suggested scores are visible only to teachers. Learners see the final score after the teacher returns their work.
- Classwork scores do not automatically update official term grades or school forms.

## Storage and sharing

Teachers can paste a file's Google Drive sharing link or choose a file with Google Picker in the Classwork editor. Both become editable learning links alongside existing resources. Before publishing, grant Viewer access in Drive to the intended learners or school group. Learners use their LRN to access Classwork and may need their school Google account to open a restricted link.

The portal has no binary upload endpoint for Classwork. Photos, PDFs, Word documents and videos stay in the learner's Google Drive. The portal stores links, file metadata, responses, submission status, scores and feedback.

The learner selects files they own through Google's Picker. A pasted link can preselect a file but must still be confirmed in Picker. The app requests only `https://www.googleapis.com/auth/drive.file`, which limits access to selected files.

Selected files are shared with the assigned teacher and active co-teachers as Viewer. Existing stronger permissions are preserved. The app does not add public `anyone` permissions, transfer ownership or send sharing notification emails. The portal verifies teacher access during attachment and immediately before turn in. Workspace policies can block sharing; the portal reports failure and does not record an unverified file submission as successful.

Students retain ownership and can edit, delete or change access later. This workflow does not freeze a copy of the submitted file. Teachers can ask students to reconnect/reattach if a link becomes unavailable.

Google refresh/access tokens are encrypted with AES-256-GCM in private server-only records. They are never returned to the browser or APK. Disconnect deletes stored credentials and attempts revocation with Google; existing shared links remain.

## Administrator: activate teacher Google Picker

Manual learning links work without Google credentials. In the `anhs-portal` Cloud project, enable Google Picker API and configure Google Auth branding, audience and the `https://www.googleapis.com/auth/drive.file` scope. Create a web OAuth client with the authorized JavaScript origin `https://asuncion-nhs.vercel.app`. For an external app in Testing, add consenting teacher test accounts. The teacher popup flow uses no client secret or redirect URI.

Restrict the browser API key to Google Picker API and these website referrers: `https://asuncion-nhs.vercel.app/*` and `https://docs.google.com/*`. Use the same Cloud project for the OAuth client, API key and numeric project number. Configure the following Vercel Production build variables and redeploy:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_CLASSWORK_PICKER_CLIENT_ID` | Web OAuth client ID |
| `NEXT_PUBLIC_CLASSWORK_PICKER_API_KEY` | Restricted browser API key |
| `NEXT_PUBLIC_CLASSWORK_PICKER_APP_ID` | Numeric Google Cloud project number |

These three values are browser configuration. Keep OAuth client secrets and access tokens out of these variables. Use a stable, explicitly allowed origin and separate credentials for staging. [Google Picker setup](https://developers.google.com/workspace/drive/picker/guides/web-picker)

## Administrator: activate learner Drive submissions

The Classwork workflow works without Google credentials. Drive attachment controls show a setup message until the required credentials exist. Never paste client secrets into chat, commit them to GitHub or include them in the APK.

1. In a school-controlled Google Cloud project, enable **Google Drive API** and **Google Picker API**.
2. Configure Google Auth branding, support contact, audience and consent. Homepage: `https://asuncion-nhs.vercel.app/classwork-info`. Classwork privacy policy: `https://asuncion-nhs.vercel.app/classwork-privacy`. Choose an audience that permits the students' actual Google accounts. If testing, add test users. External apps in Testing can have refresh tokens expire after seven days; review production publishing and any domain-verification requirements before school-wide use.
3. Create an OAuth client with application type **Web application**.
4. Register this exact authorized redirect URI:

   `https://asuncion-nhs.vercel.app/api/classwork/google/callback`

5. In the Vercel project settings, add the following as encrypted/sensitive environment variables for **Production**:

   | Variable | Value |
   | --- | --- |
   | `GOOGLE_DRIVE_CLIENT_ID` | OAuth web client ID |
   | `GOOGLE_DRIVE_CLIENT_SECRET` | OAuth web client secret |

6. Redeploy production after saving the credentials. The following application-managed values must already exist and remain stable:

   | Variable | Purpose |
   | --- | --- |
   | `ANHS_PUBLIC_ORIGIN` | Exact HTTPS origin, without a trailing slash |
   | `GOOGLE_DRIVE_TOKEN_KEY` | Base64-encoded 32-byte encryption key |
   | `CLASSWORK_SERVER_KEY` | Dedicated server capability matching the hash in `private.classwork_backend_config` |

The redirect-based Picker does not need a browser API key or a project-number Picker setting. Preview deployments intentionally cannot start authorization against the production callback. Use a separate Google client, backend capability and callback if staging is required.

## Android

The owner backup uses Android Browser Helper's Trusted Web Activity. The hosted Classwork page becomes available through the same website. Google authorization and Picker open in the system browser; the student then returns to the activity. The callback requires the same learner's portal session as the initiating request. If the external browser has a different cookie session, the student must sign in to the portal in that browser and start the attachment again. Expiring single-use state, PKCE and authenticated status polling keep requests with the correct learner. No portal session or Google token is placed in the return URL. A separate signed APK release is not created by this website change.

## Validation

`node --test tests/classwork.test.cjs` covers validation, role gates, cross-site request rejection, time conversion, encryption and mocked Drive permissions. `tests/classwork-access.sql` exercises database permissions and workflow transitions inside a rolled-back transaction. Run the repository's complete test/build checks before publishing. Live Google consent and Workspace-policy testing require the school's OAuth credentials and consenting test accounts.

Official references: [Picker redirect flow](https://developers.google.com/workspace/drive/picker/guides/desktop-mobile-picker), [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [sharing](https://developers.google.com/workspace/drive/api/guides/manage-sharing), [OAuth web-server flow](https://developers.google.com/identity/protocols/oauth2/web-server).
