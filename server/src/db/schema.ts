import { serial, text, pgTable, timestamp, integer, pgEnum, numeric } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Enums for database
export const reviewTypeEnum = pgEnum('review_type', ['style', 'bug', 'performance', 'security', 'documentation']);
export const reviewStatusEnum = pgEnum('review_status', ['pending', 'in_progress', 'completed', 'failed']);
export const severityEnum = pgEnum('severity', ['low', 'medium', 'high', 'critical']);
export const docTypeEnum = pgEnum('doc_type', ['readme', 'api_docs', 'code_comments', 'architecture']);

// Projects table
export const projectsTable = pgTable('projects', {
  id: serial('id').primaryKey(),
  gitlab_project_id: integer('gitlab_project_id').notNull().unique(),
  name: text('name').notNull(),
  web_url: text('web_url').notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
});

// Merge requests table
export const mergeRequestsTable = pgTable('merge_requests', {
  id: serial('id').primaryKey(),
  project_id: integer('project_id').notNull().references(() => projectsTable.id),
  gitlab_mr_id: integer('gitlab_mr_id').notNull(),
  gitlab_mr_iid: integer('gitlab_mr_iid').notNull(),
  title: text('title').notNull(),
  description: text('description'), // Nullable
  source_branch: text('source_branch').notNull(),
  target_branch: text('target_branch').notNull(),
  author_name: text('author_name').notNull(),
  author_username: text('author_username').notNull(),
  web_url: text('web_url').notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
});

// Code review sessions table
export const codeReviewSessionsTable = pgTable('code_review_sessions', {
  id: serial('id').primaryKey(),
  merge_request_id: integer('merge_request_id').notNull().references(() => mergeRequestsTable.id),
  status: reviewStatusEnum('status').notNull().default('pending'),
  started_at: timestamp('started_at').defaultNow().notNull(),
  completed_at: timestamp('completed_at'), // Nullable
  error_message: text('error_message'), // Nullable
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
});

// Review findings table
export const reviewFindingsTable = pgTable('review_findings', {
  id: serial('id').primaryKey(),
  review_session_id: integer('review_session_id').notNull().references(() => codeReviewSessionsTable.id),
  type: reviewTypeEnum('type').notNull(),
  severity: severityEnum('severity').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  file_path: text('file_path'), // Nullable
  line_number: integer('line_number'), // Nullable
  suggestion: text('suggestion'), // Nullable
  ai_confidence: numeric('ai_confidence', { precision: 3, scale: 2 }).notNull(), // 0.00 to 1.00
  gitlab_comment_id: integer('gitlab_comment_id'), // Nullable
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
});

// Documentation entries table
export const documentationEntriesTable = pgTable('documentation_entries', {
  id: serial('id').primaryKey(),
  review_session_id: integer('review_session_id').notNull().references(() => codeReviewSessionsTable.id),
  content: text('content').notNull(),
  doc_type: docTypeEnum('doc_type').notNull(),
  file_path: text('file_path'), // Nullable
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const projectsRelations = relations(projectsTable, ({ many }) => ({
  mergeRequests: many(mergeRequestsTable),
}));

export const mergeRequestsRelations = relations(mergeRequestsTable, ({ one, many }) => ({
  project: one(projectsTable, {
    fields: [mergeRequestsTable.project_id],
    references: [projectsTable.id],
  }),
  reviewSessions: many(codeReviewSessionsTable),
}));

export const codeReviewSessionsRelations = relations(codeReviewSessionsTable, ({ one, many }) => ({
  mergeRequest: one(mergeRequestsTable, {
    fields: [codeReviewSessionsTable.merge_request_id],
    references: [mergeRequestsTable.id],
  }),
  findings: many(reviewFindingsTable),
  documentationEntries: many(documentationEntriesTable),
}));

export const reviewFindingsRelations = relations(reviewFindingsTable, ({ one }) => ({
  reviewSession: one(codeReviewSessionsTable, {
    fields: [reviewFindingsTable.review_session_id],
    references: [codeReviewSessionsTable.id],
  }),
}));

export const documentationEntriesRelations = relations(documentationEntriesTable, ({ one }) => ({
  reviewSession: one(codeReviewSessionsTable, {
    fields: [documentationEntriesTable.review_session_id],
    references: [codeReviewSessionsTable.id],
  }),
}));

// TypeScript types for the table schemas
export type Project = typeof projectsTable.$inferSelect;
export type NewProject = typeof projectsTable.$inferInsert;

export type MergeRequest = typeof mergeRequestsTable.$inferSelect;
export type NewMergeRequest = typeof mergeRequestsTable.$inferInsert;

export type CodeReviewSession = typeof codeReviewSessionsTable.$inferSelect;
export type NewCodeReviewSession = typeof codeReviewSessionsTable.$inferInsert;

export type ReviewFinding = typeof reviewFindingsTable.$inferSelect;
export type NewReviewFinding = typeof reviewFindingsTable.$inferInsert;

export type DocumentationEntry = typeof documentationEntriesTable.$inferSelect;
export type NewDocumentationEntry = typeof documentationEntriesTable.$inferInsert;

// Export all tables and relations for proper query building
export const tables = {
  projects: projectsTable,
  mergeRequests: mergeRequestsTable,
  codeReviewSessions: codeReviewSessionsTable,
  reviewFindings: reviewFindingsTable,
  documentationEntries: documentationEntriesTable,
};