import { z } from 'zod';

// Enums for code review types and statuses
export const reviewTypeEnum = z.enum(['style', 'bug', 'performance', 'security', 'documentation']);
export const reviewStatusEnum = z.enum(['pending', 'in_progress', 'completed', 'failed']);
export const severityEnum = z.enum(['low', 'medium', 'high', 'critical']);

// GitLab webhook event schema
export const gitlabWebhookSchema = z.object({
  object_kind: z.string(),
  project: z.object({
    id: z.number(),
    name: z.string(),
    web_url: z.string(),
  }),
  merge_request: z.object({
    id: z.number(),
    iid: z.number(), // Internal ID used in GitLab URLs
    title: z.string(),
    description: z.string().nullable(),
    source_branch: z.string(),
    target_branch: z.string(),
    author: z.object({
      id: z.number(),
      name: z.string(),
      username: z.string(),
    }),
    web_url: z.string(),
  }),
});

export type GitlabWebhook = z.infer<typeof gitlabWebhookSchema>;

// Project schema
export const projectSchema = z.object({
  id: z.number(),
  gitlab_project_id: z.number(),
  name: z.string(),
  web_url: z.string(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type Project = z.infer<typeof projectSchema>;

// Input schema for creating projects
export const createProjectInputSchema = z.object({
  gitlab_project_id: z.number(),
  name: z.string(),
  web_url: z.string(),
});

export type CreateProjectInput = z.infer<typeof createProjectInputSchema>;

// Merge request schema
export const mergeRequestSchema = z.object({
  id: z.number(),
  project_id: z.number(),
  gitlab_mr_id: z.number(),
  gitlab_mr_iid: z.number(),
  title: z.string(),
  description: z.string().nullable(),
  source_branch: z.string(),
  target_branch: z.string(),
  author_name: z.string(),
  author_username: z.string(),
  web_url: z.string(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type MergeRequest = z.infer<typeof mergeRequestSchema>;

// Input schema for creating merge requests
export const createMergeRequestInputSchema = z.object({
  project_id: z.number(),
  gitlab_mr_id: z.number(),
  gitlab_mr_iid: z.number(),
  title: z.string(),
  description: z.string().nullable(),
  source_branch: z.string(),
  target_branch: z.string(),
  author_name: z.string(),
  author_username: z.string(),
  web_url: z.string(),
});

export type CreateMergeRequestInput = z.infer<typeof createMergeRequestInputSchema>;

// Code review session schema
export const codeReviewSessionSchema = z.object({
  id: z.number(),
  merge_request_id: z.number(),
  status: reviewStatusEnum,
  started_at: z.coerce.date(),
  completed_at: z.coerce.date().nullable(),
  error_message: z.string().nullable(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type CodeReviewSession = z.infer<typeof codeReviewSessionSchema>;

// Input schema for creating code review sessions
export const createCodeReviewSessionInputSchema = z.object({
  merge_request_id: z.number(),
});

export type CreateCodeReviewSessionInput = z.infer<typeof createCodeReviewSessionInputSchema>;

// Input schema for updating code review sessions
export const updateCodeReviewSessionInputSchema = z.object({
  id: z.number(),
  status: reviewStatusEnum.optional(),
  completed_at: z.coerce.date().nullable().optional(),
  error_message: z.string().nullable().optional(),
});

export type UpdateCodeReviewSessionInput = z.infer<typeof updateCodeReviewSessionInputSchema>;

// Review finding schema
export const reviewFindingSchema = z.object({
  id: z.number(),
  review_session_id: z.number(),
  type: reviewTypeEnum,
  severity: severityEnum,
  title: z.string(),
  description: z.string(),
  file_path: z.string().nullable(),
  line_number: z.number().nullable(),
  suggestion: z.string().nullable(),
  ai_confidence: z.number(), // 0-1 confidence score from AI
  gitlab_comment_id: z.number().nullable(), // ID of posted GitLab comment
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type ReviewFinding = z.infer<typeof reviewFindingSchema>;

// Input schema for creating review findings
export const createReviewFindingInputSchema = z.object({
  review_session_id: z.number(),
  type: reviewTypeEnum,
  severity: severityEnum,
  title: z.string(),
  description: z.string(),
  file_path: z.string().nullable(),
  line_number: z.number().nullable(),
  suggestion: z.string().nullable(),
  ai_confidence: z.number().min(0).max(1),
});

export type CreateReviewFindingInput = z.infer<typeof createReviewFindingInputSchema>;

// Input schema for updating review findings
export const updateReviewFindingInputSchema = z.object({
  id: z.number(),
  gitlab_comment_id: z.number().optional(),
});

export type UpdateReviewFindingInput = z.infer<typeof updateReviewFindingInputSchema>;

// Documentation entry schema
export const documentationEntrySchema = z.object({
  id: z.number(),
  review_session_id: z.number(),
  content: z.string(),
  doc_type: z.enum(['readme', 'api_docs', 'code_comments', 'architecture']),
  file_path: z.string().nullable(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
});

export type DocumentationEntry = z.infer<typeof documentationEntrySchema>;

// Input schema for creating documentation entries
export const createDocumentationEntryInputSchema = z.object({
  review_session_id: z.number(),
  content: z.string(),
  doc_type: z.enum(['readme', 'api_docs', 'code_comments', 'architecture']),
  file_path: z.string().nullable(),
});

export type CreateDocumentationEntryInput = z.infer<typeof createDocumentationEntryInputSchema>;

// Input schema for processing GitLab webhook
export const processWebhookInputSchema = z.object({
  webhook: gitlabWebhookSchema,
});

export type ProcessWebhookInput = z.infer<typeof processWebhookInputSchema>;

// Review summary schema for responses
export const reviewSummarySchema = z.object({
  session_id: z.number(),
  merge_request: mergeRequestSchema,
  total_findings: z.number(),
  findings_by_type: z.record(z.number()),
  findings_by_severity: z.record(z.number()),
  documentation_entries: z.number(),
  status: reviewStatusEnum,
  completed_at: z.coerce.date().nullable(),
});

export type ReviewSummary = z.infer<typeof reviewSummarySchema>;