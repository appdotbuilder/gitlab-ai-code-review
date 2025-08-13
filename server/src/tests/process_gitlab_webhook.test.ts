import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable, mergeRequestsTable, codeReviewSessionsTable } from '../db/schema';
import { type ProcessWebhookInput, type GitlabWebhook } from '../schema';
import { processGitlabWebhook } from '../handlers/process_gitlab_webhook';
import { eq } from 'drizzle-orm';

// Test webhook data for merge request
const testWebhookMergeRequest: GitlabWebhook = {
  object_kind: 'merge_request',
  project: {
    id: 123,
    name: 'Test Project',
    web_url: 'https://gitlab.com/test/project',
  },
  merge_request: {
    id: 456,
    iid: 1,
    title: 'Test MR',
    description: 'Test description',
    source_branch: 'feature-branch',
    target_branch: 'main',
    author: {
      id: 789,
      name: 'John Doe',
      username: 'johndoe',
    },
    web_url: 'https://gitlab.com/test/project/-/merge_requests/1',
  },
};

// Test input for merge request webhook
const testInputMergeRequest: ProcessWebhookInput = {
  webhook: testWebhookMergeRequest,
};

// Test webhook data for non-merge request event
const testWebhookPush: GitlabWebhook = {
  ...testWebhookMergeRequest,
  object_kind: 'push',
};

const testInputPush: ProcessWebhookInput = {
  webhook: testWebhookPush,
};

describe('processGitlabWebhook', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return null for non-merge request events', async () => {
    const result = await processGitlabWebhook(testInputPush);
    
    expect(result).toBeNull();
  });

  it('should create new project and merge request for first-time webhook', async () => {
    const result = await processGitlabWebhook(testInputMergeRequest);
    
    // Verify review session was created
    expect(result).not.toBeNull();
    expect(result!.id).toBeDefined();
    expect(result!.merge_request_id).toBeDefined();
    expect(result!.status).toBe('pending');
    expect(result!.started_at).toBeInstanceOf(Date);
    expect(result!.completed_at).toBeNull();
    expect(result!.error_message).toBeNull();
    expect(result!.created_at).toBeInstanceOf(Date);
    expect(result!.updated_at).toBeInstanceOf(Date);
    
    // Verify project was created
    const projects = await db.select()
      .from(projectsTable)
      .where(eq(projectsTable.gitlab_project_id, 123))
      .execute();
    
    expect(projects).toHaveLength(1);
    expect(projects[0].name).toBe('Test Project');
    expect(projects[0].web_url).toBe('https://gitlab.com/test/project');
    
    // Verify merge request was created
    const mergeRequests = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.gitlab_mr_id, 456))
      .execute();
    
    expect(mergeRequests).toHaveLength(1);
    expect(mergeRequests[0].project_id).toBe(projects[0].id);
    expect(mergeRequests[0].gitlab_mr_iid).toBe(1);
    expect(mergeRequests[0].title).toBe('Test MR');
    expect(mergeRequests[0].description).toBe('Test description');
    expect(mergeRequests[0].source_branch).toBe('feature-branch');
    expect(mergeRequests[0].target_branch).toBe('main');
    expect(mergeRequests[0].author_name).toBe('John Doe');
    expect(mergeRequests[0].author_username).toBe('johndoe');
    expect(mergeRequests[0].web_url).toBe('https://gitlab.com/test/project/-/merge_requests/1');
    
    // Verify code review session was created
    const reviewSessions = await db.select()
      .from(codeReviewSessionsTable)
      .where(eq(codeReviewSessionsTable.merge_request_id, mergeRequests[0].id))
      .execute();
    
    expect(reviewSessions).toHaveLength(1);
    expect(reviewSessions[0].status).toBe('pending');
    expect(reviewSessions[0].started_at).toBeInstanceOf(Date);
    expect(reviewSessions[0].completed_at).toBeNull();
    expect(reviewSessions[0].error_message).toBeNull();
  });

  it('should use existing project when processing webhook for known project', async () => {
    // First, create a project manually
    const existingProjectResult = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Existing Project',
        web_url: 'https://gitlab.com/existing/project',
      })
      .returning()
      .execute();
    
    const existingProject = existingProjectResult[0];
    
    // Process webhook
    const result = await processGitlabWebhook(testInputMergeRequest);
    
    expect(result).not.toBeNull();
    
    // Verify only one project exists (the existing one was used)
    const projects = await db.select()
      .from(projectsTable)
      .where(eq(projectsTable.gitlab_project_id, 123))
      .execute();
    
    expect(projects).toHaveLength(1);
    expect(projects[0].id).toBe(existingProject.id);
    expect(projects[0].name).toBe('Existing Project'); // Should keep original name
    
    // Verify merge request uses existing project
    const mergeRequests = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.gitlab_mr_id, 456))
      .execute();
    
    expect(mergeRequests).toHaveLength(1);
    expect(mergeRequests[0].project_id).toBe(existingProject.id);
  });

  it('should use existing merge request when processing webhook for known MR', async () => {
    // First create project and merge request manually
    const projectResult = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project',
      })
      .returning()
      .execute();
    
    const project = projectResult[0];
    
    const existingMergeRequestResult = await db.insert(mergeRequestsTable)
      .values({
        project_id: project.id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Existing MR',
        description: 'Existing description',
        source_branch: 'old-feature-branch',
        target_branch: 'develop',
        author_name: 'Jane Doe',
        author_username: 'janedoe',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1',
      })
      .returning()
      .execute();
    
    const existingMergeRequest = existingMergeRequestResult[0];
    
    // Process webhook
    const result = await processGitlabWebhook(testInputMergeRequest);
    
    expect(result).not.toBeNull();
    
    // Verify only one merge request exists (the existing one was used)
    const mergeRequests = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.gitlab_mr_id, 456))
      .execute();
    
    expect(mergeRequests).toHaveLength(1);
    expect(mergeRequests[0].id).toBe(existingMergeRequest.id);
    expect(mergeRequests[0].title).toBe('Existing MR'); // Should keep original data
    
    // Verify new review session was created for existing MR
    const reviewSessions = await db.select()
      .from(codeReviewSessionsTable)
      .where(eq(codeReviewSessionsTable.merge_request_id, existingMergeRequest.id))
      .execute();
    
    expect(reviewSessions).toHaveLength(1);
    expect(reviewSessions[0].merge_request_id).toBe(existingMergeRequest.id);
    expect(reviewSessions[0].status).toBe('pending');
  });

  it('should handle merge request with null description', async () => {
    const webhookWithNullDescription: GitlabWebhook = {
      ...testWebhookMergeRequest,
      merge_request: {
        ...testWebhookMergeRequest.merge_request,
        description: null,
      },
    };
    
    const inputWithNullDescription: ProcessWebhookInput = {
      webhook: webhookWithNullDescription,
    };
    
    const result = await processGitlabWebhook(inputWithNullDescription);
    
    expect(result).not.toBeNull();
    
    // Verify merge request was created with null description
    const mergeRequests = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.gitlab_mr_id, 456))
      .execute();
    
    expect(mergeRequests).toHaveLength(1);
    expect(mergeRequests[0].description).toBeNull();
  });

  it('should create multiple review sessions for same merge request', async () => {
    // Process webhook twice
    const result1 = await processGitlabWebhook(testInputMergeRequest);
    const result2 = await processGitlabWebhook(testInputMergeRequest);
    
    expect(result1).not.toBeNull();
    expect(result2).not.toBeNull();
    expect(result1!.id).not.toBe(result2!.id);
    
    // Verify both review sessions exist
    const reviewSessions = await db.select()
      .from(codeReviewSessionsTable)
      .execute();
    
    expect(reviewSessions).toHaveLength(2);
    expect(reviewSessions[0].merge_request_id).toBe(reviewSessions[1].merge_request_id);
    expect(reviewSessions[0].id).not.toBe(reviewSessions[1].id);
  });

  it('should handle different object_kind values correctly', async () => {
    const otherEventTypes = ['push', 'issue', 'wiki_page', 'deployment'] as const;
    
    for (const eventType of otherEventTypes) {
      const webhookOtherEvent: GitlabWebhook = {
        ...testWebhookMergeRequest,
        object_kind: eventType,
      };
      
      const inputOtherEvent: ProcessWebhookInput = {
        webhook: webhookOtherEvent,
      };
      
      const result = await processGitlabWebhook(inputOtherEvent);
      expect(result).toBeNull();
    }
    
    // Verify no data was created for non-merge request events
    const projects = await db.select().from(projectsTable).execute();
    const mergeRequests = await db.select().from(mergeRequestsTable).execute();
    const reviewSessions = await db.select().from(codeReviewSessionsTable).execute();
    
    expect(projects).toHaveLength(0);
    expect(mergeRequests).toHaveLength(0);
    expect(reviewSessions).toHaveLength(0);
  });
});