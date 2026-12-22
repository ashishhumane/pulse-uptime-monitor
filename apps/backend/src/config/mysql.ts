import "./environment.ts";
export const mysqlSettings = {
  host: process.env.MYSQL_HOST || "127.0.0.1",
  port: Number(process.env.MYSQL_PORT || 3307),
  database: process.env.MYSQL_DATABASE || "uptime",
  user: process.env.MYSQL_USER || "uptime",
  password: process.env.MYSQL_PASSWORD,
};
const { user, password, host, port, database } = mysqlSettings;
export const mysqlUrl =
  "mysql://" +
  encodeURIComponent(user) +
  ":" +
  encodeURIComponent(password ?? "") +
  "@" +
  host +
  ":" +
  port +
  "/" +
  encodeURIComponent(database);
