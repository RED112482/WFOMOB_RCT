# Private RCT verification deployment

The GitHub Pages verification tab accepts local JSON. For direct authorized spreadsheet reads, deploy the separate Apps Script version. Do not publish source sheets or observation records.

1. Open https://script.google.com/ and create a standalone project named RCT Private Verification.
2. Copy scripts/verification_private_export.gs into Code.gs.
3. Add an HTML file named Verification (Apps Script adds .html). Copy scripts/Verification.html into it.
4. Project Settings > Script properties: add RCT_TEXT_ID, RCT_WEB_ID, RCT_FORM_ID. Values are the corresponding spreadsheet IDs from their URLs (between /d/ and /edit). Set the project timezone to America/Chicago.
5. Run collectRCTObservations once from the editor, authorize the requested access and confirm execution succeeds. This reads data but does not change the source sheets.
6. Deploy > New deployment > Web app. Execute as User accessing the web app. Restrict access to Only myself if offered, otherwise approved organization accounts only. Never deploy anonymously or execute as the owner for untrusted users. Each accessing user must already have read access to the source sheets.
7. Open the deployment URL. The page reads private observations through google.script.run and public forecast snapshots through GitHub Pages. Check both status lines. Click Refresh private observations to test. While open, the private observation refresh runs hourly.
8. Optional: run setupRCTPrivateExport to create an hourly private Drive JSON backup. This is not required for the direct web app connection. Do not share the backup publicly.

No credentials, deployment IDs, source IDs or private observations belong in the GitHub repository. The Apps Script HTML is a separate deployable copy; when the verification UI changes, copy the updated HTML into the Apps Script project and redeploy a new version.

If the organization restricts Apps Script deployment, use the original private export and local import workflow instead. Browser and Google authorization testing are required; this repository cannot deploy the app on your behalf.
