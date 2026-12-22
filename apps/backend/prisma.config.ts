import { defineConfig } from "prisma/config";
import { mysqlUrl } from "./src/config/mysql.ts";
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: mysqlUrl },
});
