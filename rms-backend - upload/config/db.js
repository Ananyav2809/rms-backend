// This file creates ONE connection pool to MySQL that the whole
// app reuses. A "pool" just means: instead of opening a brand new
// connection every time we need the database, we keep a small set
// of ready connections and borrow one whenever a request comes in.

const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});

module.exports = pool;
