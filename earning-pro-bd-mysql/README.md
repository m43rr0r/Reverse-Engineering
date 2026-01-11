# Earning Pro Bd (MySQL)

A full-stack offer-reward website where users earn 1 coin per verified offer completion and can withdraw via bKash, Nagad, or crypto. Credits are applied only through secure provider postbacks (server-to-server).

## Project structure

```
earning-pro-bd-mysql/
  server/
  web/
```

## Backend setup

1. Create a MySQL database and load the schema:
   ```sql
   SOURCE server/sql/schema.sql;
   ```
2. Configure environment variables using `server/.env.example` as a template.
3. Install dependencies and start the server:
   ```bash
   cd server
   npm install
   npm start
   ```

The API runs on `http://localhost:4000` by default.

## Frontend

Open the HTML files in the `web/` folder. Update API base URLs in `web/assets/js/app.js` and `web/assets/js/admin.js` if the server runs on another host.

## Secure postback flow

Offer providers credit a user only by calling:

```
GET /api/postback/complete?userId=123&eventId=abc&sig=HMAC
```

Where `sig = HMAC_SHA256(POSTBACK_SECRET, "${userId}:${eventId}")`.

## Admin bootstrap

Set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` to automatically create a super admin on server start.
