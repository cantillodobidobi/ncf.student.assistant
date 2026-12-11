# AssistFlow – NCF (Vercel + Supabase)

A Next.js web application starter for the Naga College Foundation Student Assistant Application and Placement System. The repository root is the Next.js project root: `app/` and `package.json` are at the top level.

## Included

- Applicant login and student registration styled to match the two supplied AssistFlow Figma screenshots (NCF green/gold branding, split login, student registration form).
- Four role workspaces: Applicant, OSA, Department, SASP.
- Applicant application submission and status tracking.
- Department student-assistant requisition submission and status tracking.
- OSA review/forward workflow and application progression.
- SASP applicant and requisition review actions.
- Shared Supabase PostgreSQL records, Supabase Auth and RLS policy starter.
- Private Supabase Storage bucket for applicant document uploads.
- Vercel-ready Next.js project structure.

## Important scope notes

This is a functional academic prototype foundation, not an approved production deployment. Configure Supabase and test every role and policy before entering real student data. The project currently provides a simple status workflow UI; it does not implement full GTC integrations, automated email notifications, secure document uploads, final interview scheduling, slot-based placement assignment UI, or a full records-retention module. These should be completed and security-reviewed before institutional use.

The Figma screenshots supplied were the Applicant Login and Registration only. OSA, Department and SASP dashboards use the same NCF brand colors but are functional layouts based on the project requirements, not claimed exact Figma reproductions.

## 1. Create Supabase project

1. Visit https://supabase.com and create a project.
2. Wait until the database is ready.
3. Open **SQL Editor → New query**.
4. Open `supabase/schema.sql` from this project, copy its entire contents, paste into SQL Editor, and click **Run**.
5. Open **Project Settings → API** (or API Keys).
6. Copy the Project URL and the public anon/publishable key. Never use a `service_role` or secret key in the browser.

## 2. Configure authentication

In Supabase, open **Authentication → URL Configuration**:
- Set Site URL to your Vercel production URL after first deployment, or temporarily use `http://localhost:3000` during local testing.
- Add redirect URLs for `http://localhost:3000/**` and your Vercel URL `https://YOUR-PROJECT.vercel.app/**`.
- For a real NCF deployment, configure an email provider and restrict signups to approved NCF school email addresses using server-side validation and institutional policy. The prototype checks `@ncf.edu.ph` in the browser; that check alone is not a security boundary.

## 3. Configure staff accounts

Student registration automatically creates an `applicant` profile. OSA, Department, and SASP accounts must be created by an authorized administrator.

For a classroom prototype:
1. Create each staff account from Supabase **Authentication → Users → Add user**.
2. Copy its user UUID.
3. In SQL Editor, update the corresponding profile role and department name:

```sql
update public.profiles set role='osa' where id='USER_UUID';
update public.profiles set role='sasp' where id='USER_UUID';
update public.profiles set role='department', department_name='College of Computer Studies' where id='USER_UUID';
```

Replace `USER_UUID` with the actual UUID for each account. Do not share admin credentials with students. For production, replace manual role changes with a protected administrative provisioning process and review all RLS policies.

## 4. Run locally

Requirements: Node.js 18.17 or newer.

```bash
npm install
```

Create `.env.local` in the project root:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
```

Then run:

```bash
npm run dev
```

Open http://localhost:3000.

## 5. Deploy to Vercel

1. Upload the **contents of this folder** to the root of a GitHub repository. Do not upload the ZIP itself and do not put the project inside an extra nested folder.
2. In Vercel choose **Add New → Project**, then import the GitHub repository.
3. Framework Preset: **Next.js**.
4. Root Directory: `./` (the root where `package.json` and `app/` are visible).
5. In Environment Variables, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
6. Click **Deploy**.
7. After deployment, copy the Vercel URL into Supabase Authentication → URL Configuration as the Site URL and allowed redirect URL. Redeploy if you change environment variables.

## 6. Role workflow

- Applicant: register, verify email, sign in, submit application, view status.
- OSA: reviews applicant records, advances application status, forwards requisitions.
- SASP: records applicant evaluation decisions and requisition decisions.
- Department: submits requisitions and views its own requisition records.

### Status values used

Applications: `submitted`, `osa_review`, `forwarded_to_sasp`, `sasp_approved`, `sasp_rejected`, `gtc_endorsed`, `gtc_testing`, `final_interview`, `for_placement`, `placed`, `returned`.

Requisitions: `submitted`, `forwarded_to_sasp`, `approved`, `rejected`, `returned`.

## Security and data warning

- Do not put Supabase service-role keys in `NEXT_PUBLIC_*` variables or client code.
- The included RLS policies are a prototype baseline and must be reviewed and tested by a qualified developer before real deployment. In particular, the sample staff role setup and cross-role record visibility need institutional security review.
- The document upload is a basic private Storage implementation; review file-type/size validation, malware scanning, retention rules, and access policies before institutional use.
- Use test accounts and fictional student data until the application has been reviewed and approved by NCF.
