# Deploy Career Canvas Hosting from GitHub

Only Firebase Hosting for **cv-generator-pepper** is deployed. The workflow never publishes Functions, Firestore, Storage, authentication configuration, or billing changes.

Automatic deployment is **off by default**. When explicitly enabled, eligible pushes or merges to protected `main` run install, lint, tests and a build before deploying that run's artifact. Force-pushes, branch deletion, stale commits, fork workflows, and reruns do not deploy. The repository owner can still dispatch a release with the exact current `main` SHA; the manual path also runs the checks.

## One-time setup (Google Cloud project administrator)

Use only project ID `cv-generator-pepper`, project number `672053448298`. Do not reuse the Portfolio or Matchvalue deploy identities. See Google's [Workload Identity Federation instructions](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines).

1. Create (or verify) the dedicated, keyless service account `github-hosting-deploy@cv-generator-pepper.iam.gserviceaccount.com`. Grant it [Firebase Hosting Admin (`roles/firebasehosting.admin`) and API Keys Viewer (`roles/serviceusage.apiKeysViewer`)](https://firebase.google.com/docs/projects/iam/roles-predefined-product#hosting) in this project only. Firebase requires the second, read-only role for Firebase CLI deployments. Do not grant Owner, Editor, or backend access and do not generate or upload a key.
2. In Google Cloud IAM, create a dedicated Workload Identity pool and OIDC provider. Set issuer to `https://token.actions.githubusercontent.com`, use the default audience, map `google.subject=assertion.sub` and `attribute.repository_id=assertion.repository_id`, and require this attribute condition:

   ```text
   assertion.repository_owner_id == '94068668' &&
   assertion.repository_id == '1324131031' &&
   assertion.ref == 'refs/heads/main' &&
   assertion.workflow_ref == 'AVTpepper/cv-generator/.github/workflows/deploy-hosting.yml@refs/heads/main' &&
   assertion.environment == 'career-canvas-production' &&
   assertion.run_attempt == '1' &&
   (
     (assertion.event_name == 'push' && string(assertion.ref_protected) == 'true') ||
     (assertion.event_name == 'workflow_dispatch' && assertion.actor_id == '94068668')
   )
   ```

3. Grant `roles/iam.workloadIdentityUser` on the **specific deploy service account** to only this pool's repository identity, not to the full pool:

   ```text
   principalSet://iam.googleapis.com/projects/672053448298/locations/global/workloadIdentityPools/POOL_ID/attribute.repository_id/1324131031
   ```

4. In [GitHub repository environments](https://github.com/AVTpepper/cv-generator/settings/environments), create `career-canvas-production` and restrict deployment to `main`. Set these **environment variables** (not secrets):

   | Variable | Value |
   | --- | --- |
   | `CAREER_CANVAS_WIF_PROVIDER` | `projects/672053448298/locations/global/workloadIdentityPools/POOL_ID/providers/PROVIDER_ID` |
   | `CAREER_CANVAS_DEPLOY_SERVICE_ACCOUNT` | `github-hosting-deploy@cv-generator-pepper.iam.gserviceaccount.com` |

## Turn on automatic deployment

Leave it off until the project owner confirms the billing/usage setup and a first manual release verifies the Hosting connection.

1. Protect `main` in GitHub with an active ruleset or branch protection that enforces approved changes. Disable force pushes and deletion. The repository and branch are the authorization boundary for automatic releases; do not allow untrusted writers or bypasses. Keep the production environment limited to the exact `main` branch, without a required deployment reviewer if the owner wants it completely automatic.
2. Update the Google provider condition above and verify a manual release still works. Do not copy deployment keys or reuse another Firebase project’s identity.
3. In **Settings → Secrets and variables → Actions → Variables**, set the repository variable `CAREER_CANVAS_AUTO_DEPLOY` to `true`. This is a repository variable, not a secret or environment variable. The next eligible push to `main` triggers deployment. Remove the variable or set it to `false` to stop future automatic runs; cancel a pending/in-progress run separately if needed.

The public Firebase Web App config comes from the existing Hosting site and is checked against the exact project, public app ID, auth domain and bucket before the build. No Web App secret or OpenAI key is required. Until the scoped identity and environment variables match, the workflow stops before deployment.

## Release and verify

- For a manual release after review and merge, open **Actions → Deploy Career Canvas Hosting → Run workflow**, select `main`, and enter the reviewed full commit SHA. The build job has no deployment identity; the deploy job accepts only its exact-run artifact and uses short-lived credentials.
- Check the run result and confirm [the live app](https://cv-generator-pepper.web.app/) shows the new asset. Verify the signed-out login gate and, using the owner account, check Discover Jobs, Next Actions, and the draft review path. No Functions, Firestore, Storage, authentication configuration, or billing changes are part of the deploy.
- Roll back using Firebase Hosting release history for **cv-generator-pepper**, selecting the last verified version. Pause automatic deployment first if the broken release could recur. Do not dispatch an old SHA through a changed main.
