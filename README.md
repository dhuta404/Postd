# Postd

Cleaned deployment repository for the Postd web application.

## Runtime stack

- Node.js + Express
- MariaDB / MySQL
- Static HTML/CSS/JS pages served from `pages/` and `app/`
- Firebase Web SDK on the frontend for authentication/profile sync

## Local run

```bash
npm install
npm start
```

Open:

- `http://localhost:3000/pages/index.html`

## Required environment variables

Create a `.env` file or configure these in Azure App Service:

```env
DB_HOST=
DB_PORT=3306
DB_USER=
DB_PASSWORD=
DB_NAME=
PORT=3000
```

## Azure deploy

Use Zip Deploy or Deployment Center with the repository contents packaged at the zip root, then restart the Web App.
