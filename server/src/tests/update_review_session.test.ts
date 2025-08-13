import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable, mergeRequestsTable, codeReviewSessionsTable } from '../db/schema';
import { type UpdateCodeReviewSessionInput } from '../schema';
import { updateReviewSession } from '../handlers/update_review_session';
import { eq } from 'drizzle-orm';

describe('updateReviewSession', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Create prerequisite data for testing
  const setupTestData = async () => {
    // Create a test project
    const projectResult = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();

    const project = projectResult[0];

    // Create a test merge request
    const mrResult = await db.insert(mergeRequestsTable)
      .values({
        project_id: project.id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test description',
        source_branch: 'feature',
        target_branch: 'main',
        author_name: 'Test User',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    const mergeRequest = mrResult[0];

    // Create a test review session
    const sessionResult = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id,
        status: 'pending'
      })
      .returning()
      .execute();

    return sessionResult[0];
  };

  it('should update review session status', async () => {
    const session = await setupTestData();

    const updateInput: UpdateCodeReviewSessionInput = {
      id: session.id,
      status: 'in_progress'
    };

    const result = await updateReviewSession(updateInput);

    expect(result.id).toEqual(session.id);
    expect(result.status).toEqual('in_progress');
    expect(result.merge_request_id).toEqual(session.merge_request_id);
    expect(result.started_at).toBeInstanceOf(Date);
    expect(result.completed_at).toBeNull();
    expect(result.error_message).toBeNull();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
    expect(result.updated_at > session.updated_at).toBe(true);
  });

  it('should update review session with completion details', async () => {
    const session = await setupTestData();
    const completedAt = new Date();

    const updateInput: UpdateCodeReviewSessionInput = {
      id: session.id,
      status: 'completed',
      completed_at: completedAt
    };

    const result = await updateReviewSession(updateInput);

    expect(result.id).toEqual(session.id);
    expect(result.status).toEqual('completed');
    expect(result.completed_at).toBeInstanceOf(Date);
    expect(result.completed_at?.getTime()).toEqual(completedAt.getTime());
    expect(result.error_message).toBeNull();
  });

  it('should update review session with error message', async () => {
    const session = await setupTestData();
    const errorMessage = 'AI service temporarily unavailable';

    const updateInput: UpdateCodeReviewSessionInput = {
      id: session.id,
      status: 'failed',
      error_message: errorMessage
    };

    const result = await updateReviewSession(updateInput);

    expect(result.id).toEqual(session.id);
    expect(result.status).toEqual('failed');
    expect(result.error_message).toEqual(errorMessage);
    expect(result.completed_at).toBeNull();
  });

  it('should update multiple fields simultaneously', async () => {
    const session = await setupTestData();
    const completedAt = new Date();
    const errorMessage = 'Partial completion with warnings';

    const updateInput: UpdateCodeReviewSessionInput = {
      id: session.id,
      status: 'completed',
      completed_at: completedAt,
      error_message: errorMessage
    };

    const result = await updateReviewSession(updateInput);

    expect(result.id).toEqual(session.id);
    expect(result.status).toEqual('completed');
    expect(result.completed_at).toBeInstanceOf(Date);
    expect(result.completed_at?.getTime()).toEqual(completedAt.getTime());
    expect(result.error_message).toEqual(errorMessage);
  });

  it('should update session in database', async () => {
    const session = await setupTestData();

    const updateInput: UpdateCodeReviewSessionInput = {
      id: session.id,
      status: 'in_progress'
    };

    await updateReviewSession(updateInput);

    // Verify the update was persisted to the database
    const sessions = await db.select()
      .from(codeReviewSessionsTable)
      .where(eq(codeReviewSessionsTable.id, session.id))
      .execute();

    expect(sessions).toHaveLength(1);
    expect(sessions[0].status).toEqual('in_progress');
    expect(sessions[0].updated_at > session.updated_at).toBe(true);
  });

  it('should handle null completed_at explicitly', async () => {
    const session = await setupTestData();

    // First set completed_at to a date
    await updateReviewSession({
      id: session.id,
      completed_at: new Date()
    });

    // Then set it back to null
    const updateInput: UpdateCodeReviewSessionInput = {
      id: session.id,
      completed_at: null
    };

    const result = await updateReviewSession(updateInput);

    expect(result.completed_at).toBeNull();
  });

  it('should handle null error_message explicitly', async () => {
    const session = await setupTestData();

    // First set error_message to a value
    await updateReviewSession({
      id: session.id,
      error_message: 'Some error'
    });

    // Then set it back to null
    const updateInput: UpdateCodeReviewSessionInput = {
      id: session.id,
      error_message: null
    };

    const result = await updateReviewSession(updateInput);

    expect(result.error_message).toBeNull();
  });

  it('should throw error for non-existent session', async () => {
    const updateInput: UpdateCodeReviewSessionInput = {
      id: 99999,
      status: 'completed'
    };

    expect(updateReviewSession(updateInput)).rejects.toThrow(/not found/i);
  });

  it('should preserve unchanged fields', async () => {
    const session = await setupTestData();
    const originalStatus = session.status;
    const originalStartedAt = session.started_at;

    const updateInput: UpdateCodeReviewSessionInput = {
      id: session.id,
      error_message: 'Test error'
    };

    const result = await updateReviewSession(updateInput);

    expect(result.status).toEqual(originalStatus);
    expect(result.started_at.getTime()).toEqual(originalStartedAt.getTime());
    expect(result.error_message).toEqual('Test error');
    expect(result.merge_request_id).toEqual(session.merge_request_id);
    expect(result.created_at.getTime()).toEqual(session.created_at.getTime());
  });
});