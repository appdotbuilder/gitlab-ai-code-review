import { initTRPC } from '@trpc/server';
import { createHTTPServer } from '@trpc/server/adapters/standalone';
import 'dotenv/config';
import cors from 'cors';
import superjson from 'superjson';
import { z } from 'zod';

// Import schemas
import {
  processWebhookInputSchema,
  createProjectInputSchema,
  createMergeRequestInputSchema,
  createCodeReviewSessionInputSchema,
  updateCodeReviewSessionInputSchema,
  createReviewFindingInputSchema,
  updateReviewFindingInputSchema,
  createDocumentationEntryInputSchema,
} from './schema';

// Import handlers
import { processGitlabWebhook } from './handlers/process_gitlab_webhook';
import { createProject } from './handlers/create_project';
import { createMergeRequest } from './handlers/create_merge_request';
import { createReviewSession } from './handlers/create_review_session';
import { updateReviewSession } from './handlers/update_review_session';
import { createReviewFinding } from './handlers/create_review_finding';
import { updateReviewFinding } from './handlers/update_review_finding';
import { createDocumentationEntry } from './handlers/create_documentation_entry';
import { getReviewSummary } from './handlers/get_review_summary';
import { getProjects } from './handlers/get_projects';
import { getReviewSessions } from './handlers/get_review_sessions';
import { getReviewFindings } from './handlers/get_review_findings';
import { getDocumentationEntries } from './handlers/get_documentation_entries';

const t = initTRPC.create({
  transformer: superjson,
});

const publicProcedure = t.procedure;
const router = t.router;

const appRouter = router({
  // Health check endpoint
  healthcheck: publicProcedure.query(() => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }),

  // Webhook processing - main entry point for GitLab integration
  processWebhook: publicProcedure
    .input(processWebhookInputSchema)
    .mutation(({ input }) => processGitlabWebhook(input)),

  // Project management
  createProject: publicProcedure
    .input(createProjectInputSchema)
    .mutation(({ input }) => createProject(input)),

  getProjects: publicProcedure
    .query(() => getProjects()),

  // Merge request management
  createMergeRequest: publicProcedure
    .input(createMergeRequestInputSchema)
    .mutation(({ input }) => createMergeRequest(input)),

  // Code review session management
  createReviewSession: publicProcedure
    .input(createCodeReviewSessionInputSchema)
    .mutation(({ input }) => createReviewSession(input)),

  updateReviewSession: publicProcedure
    .input(updateCodeReviewSessionInputSchema)
    .mutation(({ input }) => updateReviewSession(input)),

  getReviewSessions: publicProcedure
    .input(z.object({ projectId: z.number().optional() }))
    .query(({ input }) => getReviewSessions(input.projectId)),

  getReviewSummary: publicProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(({ input }) => getReviewSummary(input.sessionId)),

  // Review findings management
  createReviewFinding: publicProcedure
    .input(createReviewFindingInputSchema)
    .mutation(({ input }) => createReviewFinding(input)),

  updateReviewFinding: publicProcedure
    .input(updateReviewFindingInputSchema)
    .mutation(({ input }) => updateReviewFinding(input)),

  getReviewFindings: publicProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(({ input }) => getReviewFindings(input.sessionId)),

  // Documentation management
  createDocumentationEntry: publicProcedure
    .input(createDocumentationEntryInputSchema)
    .mutation(({ input }) => createDocumentationEntry(input)),

  getDocumentationEntries: publicProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(({ input }) => getDocumentationEntries(input.sessionId)),
});

export type AppRouter = typeof appRouter;

async function start() {
  const port = process.env['SERVER_PORT'] || 2022;
  const server = createHTTPServer({
    middleware: (req, res, next) => {
      cors()(req, res, next);
    },
    router: appRouter,
    createContext() {
      return {};
    },
  });
  server.listen(port);
  console.log(`AI Code Review TRPC server listening at port: ${port}`);
  console.log(`GitLab webhook endpoint: POST http://localhost:${port}/processWebhook`);
}

start();