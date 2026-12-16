# Square Up

A no-account shared ledger for trips, dinners, and group expenses.

## Local Development

```bash
npm run dev
```

The app uses Firestore through server-side API routes. Local writes require
Google Application Default Credentials with access to the target GCP project.

## Deploy

```bash
gcloud app deploy --project=splitwisdomapp
```

Map `squareup.thebillyorr.com` to this App Engine app, then keep the DNS record
as DNS-only at your registrar.
