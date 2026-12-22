import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../generated/prisma/client.ts";
import { mysqlSettings } from "../config/mysql.ts";
export const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({ ...mysqlSettings, connectionLimit: 10 }),
});
