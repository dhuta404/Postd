require("dotenv").config();

const express = require("express");
const path = require("path");
const { withDb } = require("./db");

const app = express();
const hostname = "0.0.0.0";
const port = Number(process.env.PORT || 3000);
const projectRoot = path.resolve(__dirname, "..");
const noteColors = ["blue", "pink", "yellow"];
const noteRotations = [-7, -4, -2, 2, 4, 7];

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

app.use("/app", express.static(path.join(projectRoot, "app")));
app.use("/pages", express.static(path.join(projectRoot, "pages")));

function cleanText(value, max = 5000) {
  return String(value || "").trim().slice(0, max);
}

function toJson(value, fallback) {
  if (!value) {
    return fallback;
  }

  if (typeof value !== "string") {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function getUid(req, bodyKey = "firebaseUid") {
  return cleanText(
    req.get("x-firebase-uid") ||
      req.body?.[bodyKey] ||
      req.query?.uid,
    128
  );
}

function parseNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function httpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function normalizeMessage(row) {
  return {
    id: Number(row.id),
    senderUid: row.senderUid,
    recipientUid: row.recipientUid,
    senderName: row.senderName,
    recipientName: row.recipientName,
    senderEmail: row.senderEmail,
    recipientEmail: row.recipientEmail,
    senderImage: row.senderImage || "",
    recipientImage: row.recipientImage || "",
    subject: row.subject || "",
    body: row.body || "",
    payload: toJson(row.payload, {}),
    createdAt: row.createdAt
  };
}

function normalizeBulletin(row) {
  return {
    id: Number(row.id),
    authorUid: row.authorUid,
    authorName: row.authorName,
    authorEmail: row.authorEmail,
    authorImage: row.authorImage || "",
    title: row.title || "",
    content: row.content || "",
    noteColor: row.noteColor || "blue",
    posX: Number(row.posX || 0),
    posY: Number(row.posY || 0),
    rotation: Number(row.rotation || 0),
    likeCount: Number(row.likeCount || 0),
    bookmarkCount: Number(row.bookmarkCount || 0),
    likedByMe: Boolean(row.likedByMe),
    bookmarkedByMe: Boolean(row.bookmarkedByMe),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

async function ensureColumn(conn, tableName, columnName, definition) {
  const rows = await conn.query(
    `SHOW COLUMNS FROM ${tableName} LIKE ?`,
    [columnName]
  );

  if (!rows.length) {
    await conn.query(
      `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`
    );
  }
}

async function initDb() {
  await withDb(async (conn) => {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        firebase_uid VARCHAR(128) PRIMARY KEY,
        email VARCHAR(255) UNIQUE,
        name VARCHAR(120) NOT NULL,
        pronouns VARCHAR(60) DEFAULT '',
        bio TEXT,
        profile_image LONGTEXT,
        color_group VARCHAR(32),
        survey_answers LONGTEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        sender_uid VARCHAR(128) NOT NULL,
        recipient_uid VARCHAR(128) NOT NULL,
        subject VARCHAR(160) DEFAULT '',
        body TEXT NOT NULL,
        payload LONGTEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_messages_sender FOREIGN KEY (sender_uid) REFERENCES users(firebase_uid) ON DELETE CASCADE,
        CONSTRAINT fk_messages_recipient FOREIGN KEY (recipient_uid) REFERENCES users(firebase_uid) ON DELETE CASCADE
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS bulletin_posts (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        author_uid VARCHAR(128) NOT NULL,
        title VARCHAR(200) NOT NULL,
        content TEXT NOT NULL,
        note_color VARCHAR(16) NOT NULL DEFAULT 'blue',
        pos_x INT NOT NULL DEFAULT 40,
        pos_y INT NOT NULL DEFAULT 40,
        rotation DECIMAL(5,2) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_bulletin_author FOREIGN KEY (author_uid) REFERENCES users(firebase_uid) ON DELETE CASCADE
      )
    `);

    await ensureColumn(conn, "bulletin_posts", "note_color", "VARCHAR(16) NOT NULL DEFAULT 'blue'");
    await ensureColumn(conn, "bulletin_posts", "pos_x", "INT NOT NULL DEFAULT 40");
    await ensureColumn(conn, "bulletin_posts", "pos_y", "INT NOT NULL DEFAULT 40");
    await ensureColumn(conn, "bulletin_posts", "rotation", "DECIMAL(5,2) NOT NULL DEFAULT 0");
    await ensureColumn(
      conn,
      "bulletin_posts",
      "updated_at",
      "TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"
    );

    await conn.query(`
      CREATE TABLE IF NOT EXISTS bulletin_likes (
        post_id BIGINT UNSIGNED NOT NULL,
        user_uid VARCHAR(128) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (post_id, user_uid),
        CONSTRAINT fk_bulletin_likes_post FOREIGN KEY (post_id) REFERENCES bulletin_posts(id) ON DELETE CASCADE,
        CONSTRAINT fk_bulletin_likes_user FOREIGN KEY (user_uid) REFERENCES users(firebase_uid) ON DELETE CASCADE
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS bulletin_bookmarks (
        post_id BIGINT UNSIGNED NOT NULL,
        user_uid VARCHAR(128) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (post_id, user_uid),
        CONSTRAINT fk_bulletin_bookmarks_post FOREIGN KEY (post_id) REFERENCES bulletin_posts(id) ON DELETE CASCADE,
        CONSTRAINT fk_bulletin_bookmarks_user FOREIGN KEY (user_uid) REFERENCES users(firebase_uid) ON DELETE CASCADE
      )
    `);
  });
}

async function upsertUser(conn, input = {}) {
  const firebaseUid = cleanText(input.firebaseUid, 128);
  const email = cleanText(input.email, 255);
  const name = cleanText(input.name, 120);

  if (!firebaseUid || !email || !name) {
    throw httpError("firebaseUid, email, and name are required.");
  }

  const pronouns = cleanText(input.pronouns, 60);
  const bio = cleanText(input.bio, 2000);
  const profileImage = cleanText(input.profileImage, 8_000_000);
  const colorGroup = cleanText(input.colorGroup, 32);
  const surveyAnswers = JSON.stringify(toJson(input.surveyAnswers, []));

  await conn.query(
    `
      INSERT INTO users (
        firebase_uid,
        email,
        name,
        pronouns,
        bio,
        profile_image,
        color_group,
        survey_answers
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        email = VALUES(email),
        name = VALUES(name),
        pronouns = VALUES(pronouns),
        bio = VALUES(bio),
        profile_image = VALUES(profile_image),
        color_group = VALUES(color_group),
        survey_answers = VALUES(survey_answers)
    `,
    [
      firebaseUid,
      email,
      name,
      pronouns,
      bio,
      profileImage || null,
      colorGroup || null,
      surveyAnswers
    ]
  );
}

async function findRecipient(conn, input = {}) {
  const recipientUid = cleanText(input.recipientUid, 128);
  const recipientEmail = cleanText(input.recipientEmail, 255);
  const recipientName = cleanText(input.recipientName, 120);

  if (recipientUid) {
    const rows = await conn.query(
      `
        SELECT firebase_uid AS firebaseUid, email, name
        FROM users
        WHERE firebase_uid = ?
        LIMIT 1
      `,
      [recipientUid]
    );

    return rows[0] || null;
  }

  if (recipientEmail) {
    const rows = await conn.query(
      `
        SELECT firebase_uid AS firebaseUid, email, name
        FROM users
        WHERE email = ?
        LIMIT 1
      `,
      [recipientEmail]
    );

    return rows[0] || null;
  }

  if (recipientName) {
    const rows = await conn.query(
      `
        SELECT firebase_uid AS firebaseUid, email, name
        FROM users
        WHERE name = ?
        LIMIT 1
      `,
      [recipientName]
    );

    return rows[0] || null;
  }

  return null;
}

async function insertPostcard(conn, input = {}) {
  const senderUid = cleanText(input.senderUid, 128);
  const senderEmail = cleanText(input.senderEmail, 255);
  const senderName = cleanText(input.senderName, 120);
  const subject = cleanText(input.subject, 160);
  const body = cleanText(input.body, 8000);
  const payload = JSON.stringify(toJson(input.payload, {}));

  if (!senderUid || !senderEmail || !senderName || !body) {
    throw httpError("senderUid, senderEmail, senderName, and body are required.");
  }

  await upsertUser(conn, {
    firebaseUid: senderUid,
    email: senderEmail,
    name: senderName
  });

  const recipient = await findRecipient(conn, input);

  if (!recipient) {
    throw httpError("Recipient not found. Ask them to sign in once, then pick them from the suggestions.", 404);
  }

  const result = await conn.query(
    `
      INSERT INTO messages (
        sender_uid,
        recipient_uid,
        subject,
        body,
        payload
      )
      VALUES (?, ?, ?, ?, ?)
    `,
    [senderUid, recipient.firebaseUid, subject, body, payload]
  );

  const rows = await conn.query(
    `
      SELECT
        m.id,
        m.sender_uid AS senderUid,
        m.recipient_uid AS recipientUid,
        m.subject,
        m.body,
        m.payload,
        m.created_at AS createdAt,
        sender.name AS senderName,
        sender.email AS senderEmail,
        sender.profile_image AS senderImage,
        recipient.name AS recipientName,
        recipient.email AS recipientEmail,
        recipient.profile_image AS recipientImage
      FROM messages m
      JOIN users sender ON sender.firebase_uid = m.sender_uid
      JOIN users recipient ON recipient.firebase_uid = m.recipient_uid
      WHERE m.id = ?
      LIMIT 1
    `,
    [Number(result.insertId)]
  );

  return normalizeMessage(rows[0]);
}

async function fetchMessages(conn, firebaseUid, box) {
  const isInbox = box === "inbox";
  const ownerColumn = isInbox ? "m.recipient_uid" : "m.sender_uid";

  const rows = await conn.query(
    `
      SELECT
        m.id,
        m.sender_uid AS senderUid,
        m.recipient_uid AS recipientUid,
        m.subject,
        m.body,
        m.payload,
        m.created_at AS createdAt,
        sender.name AS senderName,
        sender.email AS senderEmail,
        sender.profile_image AS senderImage,
        recipient.name AS recipientName,
        recipient.email AS recipientEmail,
        recipient.profile_image AS recipientImage
      FROM messages m
      JOIN users sender ON sender.firebase_uid = m.sender_uid
      JOIN users recipient ON recipient.firebase_uid = m.recipient_uid
      WHERE ${ownerColumn} = ?
      ORDER BY m.created_at DESC, m.id DESC
    `,
    [firebaseUid]
  );

  return rows.map(normalizeMessage);
}

async function fetchMessageById(conn, firebaseUid, messageId) {
  const rows = await conn.query(
    `
      SELECT
        m.id,
        m.sender_uid AS senderUid,
        m.recipient_uid AS recipientUid,
        m.subject,
        m.body,
        m.payload,
        m.created_at AS createdAt,
        sender.name AS senderName,
        sender.email AS senderEmail,
        sender.profile_image AS senderImage,
        recipient.name AS recipientName,
        recipient.email AS recipientEmail,
        recipient.profile_image AS recipientImage
      FROM messages m
      JOIN users sender ON sender.firebase_uid = m.sender_uid
      JOIN users recipient ON recipient.firebase_uid = m.recipient_uid
      WHERE m.id = ?
        AND (m.sender_uid = ? OR m.recipient_uid = ?)
      LIMIT 1
    `,
    [messageId, firebaseUid, firebaseUid]
  );

  return rows[0] ? normalizeMessage(rows[0]) : null;
}

async function nextBulletinPlacement(conn) {
  const rows = await conn.query(`SELECT COUNT(*) AS total FROM bulletin_posts`);
  const total = Number(rows[0]?.total || 0);
  const column = total % 4;
  const row = Math.floor(total / 4);

  return {
    posX: 40 + (column * 220),
    posY: 40 + (row * 190),
    rotation: noteRotations[total % noteRotations.length],
    noteColor: noteColors[total % noteColors.length]
  };
}

async function fetchBulletins(conn, firebaseUid) {
  const rows = await conn.query(
    `
      SELECT
        p.id,
        p.author_uid AS authorUid,
        p.title,
        p.content,
        p.note_color AS noteColor,
        p.pos_x AS posX,
        p.pos_y AS posY,
        p.rotation,
        p.created_at AS createdAt,
        p.updated_at AS updatedAt,
        u.name AS authorName,
        u.email AS authorEmail,
        u.profile_image AS authorImage,
        (
          SELECT COUNT(*)
          FROM bulletin_likes bl
          WHERE bl.post_id = p.id
        ) AS likeCount,
        (
          SELECT COUNT(*)
          FROM bulletin_bookmarks bb
          WHERE bb.post_id = p.id
        ) AS bookmarkCount,
        EXISTS(
          SELECT 1
          FROM bulletin_likes bl
          WHERE bl.post_id = p.id AND bl.user_uid = ?
        ) AS likedByMe,
        EXISTS(
          SELECT 1
          FROM bulletin_bookmarks bb
          WHERE bb.post_id = p.id AND bb.user_uid = ?
        ) AS bookmarkedByMe
      FROM bulletin_posts p
      JOIN users u ON u.firebase_uid = p.author_uid
      ORDER BY p.created_at ASC, p.id ASC
    `,
    [firebaseUid || "", firebaseUid || ""]
  );

  return rows.map(normalizeBulletin);
}

async function createBulletin(conn, firebaseUid, input = {}) {
  const title = cleanText(input.title, 200);
  const content = cleanText(input.content, 1000);

  if (!firebaseUid || !title || !content) {
    throw httpError("firebaseUid, title, and content are required.");
  }

  const placement = await nextBulletinPlacement(conn);

  const result = await conn.query(
    `
      INSERT INTO bulletin_posts (
        author_uid,
        title,
        content,
        note_color,
        pos_x,
        pos_y,
        rotation
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [
      firebaseUid,
      title,
      content,
      cleanText(input.noteColor, 16) || placement.noteColor,
      parseNumber(input.posX, placement.posX),
      parseNumber(input.posY, placement.posY),
      parseNumber(input.rotation, placement.rotation)
    ]
  );

  const posts = await fetchBulletins(conn, firebaseUid);
  return posts.find((post) => post.id === Number(result.insertId));
}

async function toggleJoinTable(conn, tableName, keyName, keyValue, firebaseUid) {
  const existing = await conn.query(
    `SELECT 1 FROM ${tableName} WHERE ${keyName} = ? AND user_uid = ? LIMIT 1`,
    [keyValue, firebaseUid]
  );

  if (existing[0]) {
    await conn.query(
      `DELETE FROM ${tableName} WHERE ${keyName} = ? AND user_uid = ?`,
      [keyValue, firebaseUid]
    );
    return false;
  }

  await conn.query(
    `INSERT INTO ${tableName} (${keyName}, user_uid) VALUES (?, ?)`,
    [keyValue, firebaseUid]
  );
  return true;
}

async function updateBulletinPosition(conn, postId, posX, posY) {
  await conn.query(
    `
      UPDATE bulletin_posts
      SET pos_x = ?, pos_y = ?
      WHERE id = ?
    `,
    [posX, posY, postId]
  );
}

async function fetchActivity(conn, firebaseUid) {
  const ownPosts = await conn.query(
    `
      SELECT
        p.id,
        p.author_uid AS authorUid,
        p.title,
        p.content,
        p.note_color AS noteColor,
        p.pos_x AS posX,
        p.pos_y AS posY,
        p.rotation,
        p.created_at AS createdAt,
        p.updated_at AS updatedAt,
        u.name AS authorName,
        u.email AS authorEmail,
        u.profile_image AS authorImage,
        (
          SELECT COUNT(*)
          FROM bulletin_likes bl
          WHERE bl.post_id = p.id
        ) AS likeCount,
        (
          SELECT COUNT(*)
          FROM bulletin_bookmarks bb
          WHERE bb.post_id = p.id
        ) AS bookmarkCount,
        0 AS likedByMe,
        0 AS bookmarkedByMe
      FROM bulletin_posts p
      JOIN users u ON u.firebase_uid = p.author_uid
      WHERE p.author_uid = ?
      ORDER BY p.created_at DESC
    `,
    [firebaseUid]
  );

  const bookmarkedPosts = await conn.query(
    `
      SELECT
        p.id,
        p.author_uid AS authorUid,
        p.title,
        p.content,
        p.note_color AS noteColor,
        p.pos_x AS posX,
        p.pos_y AS posY,
        p.rotation,
        p.created_at AS createdAt,
        p.updated_at AS updatedAt,
        u.name AS authorName,
        u.email AS authorEmail,
        u.profile_image AS authorImage,
        (
          SELECT COUNT(*)
          FROM bulletin_likes bl
          WHERE bl.post_id = p.id
        ) AS likeCount,
        (
          SELECT COUNT(*)
          FROM bulletin_bookmarks bb
          WHERE bb.post_id = p.id
        ) AS bookmarkCount,
        EXISTS(
          SELECT 1
          FROM bulletin_likes bl
          WHERE bl.post_id = p.id AND bl.user_uid = ?
        ) AS likedByMe,
        1 AS bookmarkedByMe
      FROM bulletin_bookmarks bb
      JOIN bulletin_posts p ON p.id = bb.post_id
      JOIN users u ON u.firebase_uid = p.author_uid
      WHERE bb.user_uid = ?
      ORDER BY bb.created_at DESC
    `,
    [firebaseUid, firebaseUid]
  );

  return {
    ownPosts: ownPosts.map(normalizeBulletin),
    bookmarkedPosts: bookmarkedPosts.map(normalizeBulletin)
  };
}

async function fetchRecipientSuggestions(conn, firebaseUid, rawQuery = "") {
  const query = cleanText(rawQuery.replace(/^dear[:\s]*/i, ""), 120);
  const hasQuery = query.length > 0;
  const search = `%${query}%`;

  const bookmarkedAuthors = await conn.query(
    `
      SELECT DISTINCT
        u.firebase_uid AS firebaseUid,
        u.name,
        u.email,
        u.profile_image AS profileImage,
        'Saved sticker' AS contactLabel
      FROM bulletin_bookmarks bb
      JOIN bulletin_posts bp ON bp.id = bb.post_id
      JOIN users u ON u.firebase_uid = bp.author_uid
      WHERE bb.user_uid = ?
        AND u.firebase_uid <> ?
        AND (? = '' OR u.name LIKE ? OR u.email LIKE ?)
      ORDER BY u.name ASC
      LIMIT 8
    `,
    [firebaseUid, firebaseUid, query, search, search]
  );

  const messageContacts = await conn.query(
    `
      SELECT DISTINCT
        u.firebase_uid AS firebaseUid,
        u.name,
        u.email,
        u.profile_image AS profileImage,
        'Message contact' AS contactLabel
      FROM messages m
      JOIN users u
        ON u.firebase_uid = CASE
          WHEN m.sender_uid = ? THEN m.recipient_uid
          ELSE m.sender_uid
        END
      WHERE (m.sender_uid = ? OR m.recipient_uid = ?)
        AND u.firebase_uid <> ?
        AND (? = '' OR u.name LIKE ? OR u.email LIKE ?)
      ORDER BY u.name ASC
      LIMIT 8
    `,
    [firebaseUid, firebaseUid, firebaseUid, firebaseUid, query, search, search]
  );

  const merged = new Map();

  [...bookmarkedAuthors, ...messageContacts].forEach((row) => {
    const existing = merged.get(row.firebaseUid);
    if (!existing) {
      merged.set(row.firebaseUid, {
        ...row,
        isContact: true
      });
      return;
    }

    if (existing.contactLabel !== row.contactLabel) {
      existing.contactLabel = `${existing.contactLabel} + ${row.contactLabel}`;
    }
  });

  if (hasQuery && merged.size < 8) {
    const generalUsers = await conn.query(
      `
        SELECT
          firebase_uid AS firebaseUid,
          name,
          email,
          profile_image AS profileImage
        FROM users
        WHERE firebase_uid <> ?
          AND (name LIKE ? OR email LIKE ?)
        ORDER BY name ASC
        LIMIT 8
      `,
      [firebaseUid, search, search]
    );

    generalUsers.forEach((row) => {
      if (!merged.has(row.firebaseUid)) {
        merged.set(row.firebaseUid, {
          ...row,
          isContact: false,
          contactLabel: "Campus user"
        });
      }
    });
  }

  return [...merged.values()]
    .sort((a, b) => {
      if (a.isContact !== b.isContact) {
        return a.isContact ? -1 : 1;
      }
      return (a.name || "").localeCompare(b.name || "");
    })
    .slice(0, 8);
}

app.get("/", (req, res) => {
  res.redirect("/pages/index.html");
});

app.get("/api/health", async (req, res) => {
  try {
    await withDb((conn) => conn.query("SELECT 1"));
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post("/api/users/sync", async (req, res) => {
  try {
    await withDb((conn) => upsertUser(conn, {
      firebaseUid: getUid(req),
      email: req.body?.email,
      name: req.body?.name,
      pronouns: req.body?.pronouns,
      bio: req.body?.bio,
      profileImage: req.body?.profileImage,
      colorGroup: req.body?.colorGroup,
      surveyAnswers: req.body?.surveyAnswers
    }));
    res.json({ ok: true });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message });
  }
});

app.get("/api/users/me", async (req, res) => {
  const firebaseUid = getUid(req);

  if (!firebaseUid) {
    return res.status(400).json({ error: "uid is required." });
  }

  try {
    const rows = await withDb((conn) => conn.query(
      `
        SELECT
          firebase_uid AS firebaseUid,
          email,
          name,
          pronouns,
          bio,
          profile_image AS profileImage,
          color_group AS colorGroup,
          survey_answers AS surveyAnswers
        FROM users
        WHERE firebase_uid = ?
        LIMIT 1
      `,
      [firebaseUid]
    ));

    if (!rows[0]) {
      return res.status(404).json({ error: "User not found." });
    }

    res.json({
      ...rows[0],
      surveyAnswers: toJson(rows[0].surveyAnswers, [])
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/users/search", async (req, res) => {
  const firebaseUid = getUid(req);
  const query = cleanText(req.query?.q, 120);

  if (!firebaseUid) {
    return res.status(400).json({ error: "uid is required." });
  }

  try {
    const rows = await withDb((conn) => fetchRecipientSuggestions(conn, firebaseUid, query));
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/messages/inbox", async (req, res) => {
  const firebaseUid = getUid(req);

  if (!firebaseUid) {
    return res.status(400).json({ error: "uid is required." });
  }

  try {
    const rows = await withDb((conn) => fetchMessages(conn, firebaseUid, "inbox"));
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/messages/outbox", async (req, res) => {
  const firebaseUid = getUid(req);

  if (!firebaseUid) {
    return res.status(400).json({ error: "uid is required." });
  }

  try {
    const rows = await withDb((conn) => fetchMessages(conn, firebaseUid, "outbox"));
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/messages/:id", async (req, res) => {
  const firebaseUid = getUid(req);
  const messageId = Number(req.params.id);

  if (!firebaseUid || !messageId) {
    return res.status(400).json({ error: "uid and message id are required." });
  }

  try {
    const message = await withDb((conn) => fetchMessageById(conn, firebaseUid, messageId));

    if (!message) {
      return res.status(404).json({ error: "Message not found." });
    }

    res.json(message);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/messages", async (req, res) => {
  try {
    const message = await withDb((conn) => insertPostcard(conn, {
      senderUid: getUid(req),
      senderEmail: req.body?.senderEmail,
      senderName: req.body?.senderName,
      recipientUid: req.body?.recipientUid,
      recipientEmail: req.body?.recipientEmail,
      recipientName: req.body?.recipientName,
      subject: req.body?.subject,
      body: req.body?.body,
      payload: req.body?.payload
    }));

    res.status(201).json(message);
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message });
  }
});

app.get("/api/bulletins", async (req, res) => {
  try {
    const rows = await withDb((conn) => fetchBulletins(conn, getUid(req)));
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/bulletins", async (req, res) => {
  const firebaseUid = getUid(req);

  if (!firebaseUid) {
    return res.status(400).json({ error: "firebaseUid is required." });
  }

  try {
    const post = await withDb((conn) => createBulletin(conn, firebaseUid, req.body));
    res.status(201).json(post);
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message });
  }
});

app.post("/api/bulletins/:id/like", async (req, res) => {
  const firebaseUid = getUid(req);
  const postId = Number(req.params.id);

  if (!firebaseUid || !postId) {
    return res.status(400).json({ error: "firebaseUid and post id are required." });
  }

  try {
    const liked = await withDb((conn) => toggleJoinTable(conn, "bulletin_likes", "post_id", postId, firebaseUid));
    res.json({ liked });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/bulletins/:id/bookmark", async (req, res) => {
  const firebaseUid = getUid(req);
  const postId = Number(req.params.id);

  if (!firebaseUid || !postId) {
    return res.status(400).json({ error: "firebaseUid and post id are required." });
  }

  try {
    const bookmarked = await withDb((conn) => toggleJoinTable(conn, "bulletin_bookmarks", "post_id", postId, firebaseUid));
    res.json({ bookmarked });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.patch("/api/bulletins/:id/position", async (req, res) => {
  const firebaseUid = getUid(req);
  const postId = Number(req.params.id);

  if (!firebaseUid || !postId) {
    return res.status(400).json({ error: "firebaseUid and post id are required." });
  }

  const posX = clamp(Math.round(parseNumber(req.body?.posX, 40)), 0, 1800);
  const posY = clamp(Math.round(parseNumber(req.body?.posY, 40)), 0, 1800);

  try {
    await withDb((conn) => updateBulletinPosition(conn, postId, posX, posY));
    res.json({ ok: true, posX, posY });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/activity", async (req, res) => {
  const firebaseUid = getUid(req);

  if (!firebaseUid) {
    return res.status(400).json({ error: "uid is required." });
  }

  try {
    const activity = await withDb((conn) => fetchActivity(conn, firebaseUid));
    res.json(activity);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: "Not found." });
});

initDb()
  .then(() => {
    app.listen(port, hostname, () => {
      console.log(`Postd server running on http://${hostname}:${port}`);
    });
  })
  .catch((error) => {
    console.error("Failed to start Postd:", error);
    process.exit(1);
  });
