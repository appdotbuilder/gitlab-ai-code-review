import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable, mergeRequestsTable, codeReviewSessionsTable } from '../db/schema';
import { type CreateCodeReviewSessionInput } from '../schema';
import { createReviewSession } from '../handlers/create_review_session';
import { eq } from 'drizzle-orm';

describe('createReviewSession', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  const createTestProject = async () => {
    const result = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();
    return result[0];
  };

  const createTestMergeRequest = async (projectId: number) => {
    const result = await db.insert(mergeRequestsTable)
      .values({
        project_id: projectId,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test merge request',
        source_branch: 'feature-branch',
        target_branch: 'main',
        author_name: 'Test Author',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();
    return result[0];
  };

  it('should create a review session for valid merge request', async () => {
    // Setup test data
    const project = await createTestProject();
    const mergeRequest = await createTestMergeRequest(project.id);

    const input: CreateCodeReviewSessionInput = {
      merge_request_id: mergeRequest.id
    };

    // Execute
    const result = await createReviewSession(input);

    // Verify result
    expect(result.id).toBeDefined();
    expect(result.merge_request_id).toEqual(mergeRequest.id);
    expect(result.status).toEqual('pending');
    expect(result.started_at).toBeInstanceOf(Date);
    expect(result.completed_at).toBeNull();
    expect(result.error_message).toBeNull();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should save review session to database', async () => {
    // Setup test data
    const project = await createTestProject();
    const mergeRequest = await createTestMergeRequest(project.id);

    const input: CreateCodeReviewSessionInput = {
      merge_request_id: mergeRequest.id
    };

    // Execute
    const result = await createReviewSession(input);

    // Verify in database
    const sessions = await db.select()
      .from(codeReviewSessionsTable)
      .where(eq(codeReviewSessionsTable.id, result.id))
      .execute();

    expect(sessions).toHaveLength(1);
    expect(sessions[0].merge_request_id).toEqual(mergeRequest.id);
    expect(sessions[0].status).toEqual('pending');
    expect(sessions[0].started_at).toBeInstanceOf(Date);
    expect(sessions[0].completed_at).toBeNull();
  });

  it('should throw error for non-existent merge request', async () => {
    const input: CreateCodeReviewSessionInput = {
      merge_request_id: 999 // Non-existent ID
    };

    await expect(createReviewSession(input))
      .rejects
      .toThrow(/merge request with id 999 not found/i);
  });

  it('should throw error if active pending session already exists', async () => {
    // Setup test data
    const project = await createTestProject();
    const mergeRequest = await createTestMergeRequest(project.id);

    // Create first session
    await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id,
        status: 'pending'
      })
      .execute();

    const input: CreateCodeReviewSessionInput = {
      merge_request_id: mergeRequest.id
    };

    await expect(createReviewSession(input))
      .rejects
      .toThrow(/active review session already exists/i);
  });

  it('should throw error if active in_progress session already exists', async () => {
    // Setup test data
    const project = await createTestProject();
    const mergeRequest = await createTestMergeRequest(project.id);

    // Create first session with in_progress status
    await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id,
        status: 'in_progress'
      })
      .execute();

    const input: CreateCodeReviewSessionInput = {
      merge_request_id: mergeRequest.id
    };

    await expect(createReviewSession(input))
      .rejects
      .toThrow(/active review session already exists/i);
  });

  it('should allow creating new session when previous sessions are completed', async () => {
    // Setup test data
    const project = await createTestProject();
    const mergeRequest = await createTestMergeRequest(project.id);

    // Create completed session
    await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id,
        status: 'completed',
        completed_at: new Date()
      })
      .execute();

    const input: CreateCodeReviewSessionInput = {
      merge_request_id: mergeRequest.id
    };

    // Should not throw error
    const result = await createReviewSession(input);
    expect(result.status).toEqual('pending');
    expect(result.merge_request_id).toEqual(mergeRequest.id);
  });

  it('should allow creating new session when previous sessions are failed', async () => {
    // Setup test data
    const project = await createTestProject();
    const mergeRequest = await createTestMergeRequest(project.id);

    // Create failed session
    await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id,
        status: 'failed',
        error_message: 'Previous failure',
        completed_at: new Date()
      })
      .execute();

    const input: CreateCodeReviewSessionInput = {
      merge_request_id: mergeRequest.id
    };

    // Should not throw error
    const result = await createReviewSession(input);
    expect(result.status).toEqual('pending');
    expect(result.merge_request_id).toEqual(mergeRequest.id);
    expect(result.error_message).toBeNull(); // New session should have no error
  });

  it('should handle multiple completed sessions correctly', async () => {
    // Setup test data
    const project = await createTestProject();
    const mergeRequest = await createTestMergeRequest(project.id);

    // Create multiple completed sessions
    await db.insert(codeReviewSessionsTable)
      .values([
        {
          merge_request_id: mergeRequest.id,
          status: 'completed',
          completed_at: new Date()
        },
        {
          merge_request_id: mergeRequest.id,
          status: 'failed',
          completed_at: new Date(),
          error_message: 'Some error'
        }
      ])
      .execute();

    const input: CreateCodeReviewSessionInput = {
      merge_request_id: mergeRequest.id
    };

    // Should create new session successfully
    const result = await createReviewSession(input);
    expect(result.status).toEqual('pending');

    // Verify we now have 3 sessions total
    const allSessions = await db.select()
      .from(codeReviewSessionsTable)
      .where(eq(codeReviewSessionsTable.merge_request_id, mergeRequest.id))
      .execute();

    expect(allSessions).toHaveLength(3);
    
    // Verify the new session is the latest one
    const activeSessions = allSessions.filter(s => s.status === 'pending');
    expect(activeSessions).toHaveLength(1);
    expect(activeSessions[0].id).toEqual(result.id);
  });
});