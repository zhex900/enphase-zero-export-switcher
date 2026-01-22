// import { getDb } from '../db/index.js';
// import { sites, settings, users } from '../db/schema/index.js';
// import { eq, and } from 'drizzle-orm';
// import type { Config } from '../config/index.js';

// export function createSiteService(config: Config) {
//   if (!config.postgres?.connectionString) {
//     throw new Error('PostgreSQL connection string not configured');
//   }

//   const db = getDb(config);

//   // User operations
//   async function createOrUpdateUser(userId: string, email: string) {
//     const [user] = await db
//       .insert(users)
//       .values({
//         id: userId,
//         email,
//       })
//       .onConflictDoUpdate({
//         target: users.id,
//         set: {
//           email,
//           updatedAt: new Date(),
//         },
//       })
//       .returning();

//     return user;
//   }

//   async function getUserById(userId: string) {
//     const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
//     return user || null;
//   }

//   // Site operations
//   async function createSite(userId: string, siteData: Omit<NewSite, 'userId' | 'id' | 'createdAt' | 'updatedAt'>) {
//     const [site] = await db
//       .insert(sites)
//       .values({
//         userId,
//         ...siteData,
//       })
//       .returning();

//     // Create default settings for the site
//     await db.insert(settings).values({
//       siteId: site.id,
//     });

//     return site;
//   }

//   async function getSiteById(siteId: string) {
//     const [site] = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
//     return site || null;
//   }

//   async function getSitesByUserId(userId: string) {
//     return db.select().from(sites).where(eq(sites.userId, userId));
//   }

//   async function updateSite(siteId: string, siteData: Partial<Omit<NewSite, 'id' | 'userId' | 'createdAt'>>) {
//     const [updated] = await db
//       .update(sites)
//       .set({
//         ...siteData,
//         updatedAt: new Date(),
//       })
//       .where(eq(sites.id, siteId))
//       .returning();

//     return updated || null;
//   }

//   async function deleteSite(siteId: string) {
//     // Cascade delete will handle settings and metrics
//     await db.delete(sites).where(eq(sites.id, siteId));
//   }

//   // Settings operations
//   async function getSettingsBySiteId(siteId: string) {
//     const [setting] = await db.select().from(settings).where(eq(settings.siteId, siteId)).limit(1);
//     return setting || null;
//   }

//   async function updateSettings(
//     siteId: string,
//     settingsData: Partial<Omit<NewSetting, 'id' | 'siteId' | 'createdAt'>>
//   ) {
//     const [updated] = await db
//       .update(settings)
//       .set({
//         ...settingsData,
//         updatedAt: new Date(),
//       })
//       .where(eq(settings.siteId, siteId))
//       .returning();

//     return updated || null;
//   }

//   // Get site with settings
//   async function getSiteWithSettings(siteId: string) {
//     const site = await getSiteById(siteId);
//     if (!site) return null;

//     const siteSettings = await getSettingsBySiteId(siteId);

//     return {
//       ...site,
//       settings: siteSettings,
//     };
//   }

//   return {
//     // User operations
//     createOrUpdateUser,
//     getUserById,
//     // Site operations
//     createSite,
//     getSiteById,
//     getSitesByUserId,
//     updateSite,
//     deleteSite,
//     // Settings operations
//     getSettingsBySiteId,
//     updateSettings,
//     // Combined operations
//     getSiteWithSettings,
//   };
// }

// export type SiteService = ReturnType<typeof createSiteService>;
