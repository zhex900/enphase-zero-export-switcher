import { relations } from 'drizzle-orm';
import { users } from './users.js';
import { sites } from './sites.js';
import { settings } from './settings.js';
import { metrics } from './metrics.js';

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  sites: many(sites),
}));

export const sitesRelations = relations(sites, ({ one, many }) => ({
  user: one(users, {
    fields: [sites.userId],
    references: [users.id],
  }),
  settings: one(settings, {
    fields: [sites.id],
    references: [settings.siteId],
  }),
  metrics: many(metrics),
}));

export const settingsRelations = relations(settings, ({ one }) => ({
  site: one(sites, {
    fields: [settings.siteId],
    references: [sites.id],
  }),
}));

export const metricsRelations = relations(metrics, ({ one }) => ({
  site: one(sites, {
    fields: [metrics.siteId],
    references: [sites.id],
  }),
}));
