import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable, mergeRequestsTable, codeReviewSessionsTable } from '../db/schema';
import { getReviewSessions } from '../handlers/get_review_sessions';

describe('getReviewSessions', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array when no review sessions exist', async () => {
    const result = await getReviewSessions();

    expect(result).toEqual([]);
  });

  it('should fetch all review sessions when no project filter is provided', async () => {
    // Create test project
    const project = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project',
      })
      .returning()
      .execute();

    // Create test merge request
    const mergeRequest = await db.insert(mergeRequestsTable)
      .values({
        project_id: project[0].id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test description',
        source_branch: 'feature/test',
        target_branch: 'main',
        author_name: 'Test Author',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1',
      })
      .returning()
      .execute();

    // Create test review sessions
    const reviewSession1 = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest[0].id,
        status: 'pending',
      })
      .returning()
      .execute();

    const reviewSession2 = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest[0].id,
        status: 'completed',
        completed_at: new Date(),
      })
      .returning()
      .execute();

    const result = await getReviewSessions();

    expect(result).toHaveLength(2);
    expect(result[0].id).toEqual(reviewSession1[0].id);
    expect(result[0].merge_request_id).toEqual(mergeRequest[0].id);
    expect(result[0].status).toEqual('pending');
    expect(result[0].started_at).toBeInstanceOf(Date);
    expect(result[0].completed_at).toBeNull();
    expect(result[0].error_message).toBeNull();
    expect(result[0].created_at).toBeInstanceOf(Date);
    expect(result[0].updated_at).toBeInstanceOf(Date);

    expect(result[1].id).toEqual(reviewSession2[0].id);
    expect(result[1].status).toEqual('completed');
    expect(result[1].completed_at).toBeInstanceOf(Date);
  });

  it('should filter review sessions by project ID when provided', async () => {
    // Create two test projects
    const project1 = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Project 1',
        web_url: 'https://gitlab.com/test/project1',
      })
      .returning()
      .execute();

    const project2 = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 456,
        name: 'Project 2',
        web_url: 'https://gitlab.com/test/project2',
      })
      .returning()
      .execute();

    // Create merge requests for both projects
    const mergeRequest1 = await db.insert(mergeRequestsTable)
      .values({
        project_id: project1[0].id,
        gitlab_mr_id: 101,
        gitlab_mr_iid: 1,
        title: 'MR in Project 1',
        description: 'Test description',
        source_branch: 'feature/test1',
        target_branch: 'main',
        author_name: 'Test Author',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project1/-/merge_requests/1',
      })
      .returning()
      .execute();

    const mergeRequest2 = await db.insert(mergeRequestsTable)
      .values({
        project_id: project2[0].id,
        gitlab_mr_id: 102,
        gitlab_mr_iid: 1,
        title: 'MR in Project 2',
        description: 'Test description',
        source_branch: 'feature/test2',
        target_branch: 'main',
        author_name: 'Test Author',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project2/-/merge_requests/1',
      })
      .returning()
      .execute();

    // Create review sessions for both merge requests
    const session1 = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest1[0].id,
        status: 'pending',
      })
      .returning()
      .execute();

    const session2 = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest2[0].id,
        status: 'in_progress',
      })
      .returning()
      .execute();

    // Filter by project 1
    const result1 = await getReviewSessions(project1[0].id);

    expect(result1).toHaveLength(1);
    expect(result1[0].id).toEqual(session1[0].id);
    expect(result1[0].merge_request_id).toEqual(mergeRequest1[0].id);
    expect(result1[0].status).toEqual('pending');

    // Filter by project 2
    const result2 = await getReviewSessions(project2[0].id);

    expect(result2).toHaveLength(1);
    expect(result2[0].id).toEqual(session2[0].id);
    expect(result2[0].merge_request_id).toEqual(mergeRequest2[0].id);
    expect(result2[0].status).toEqual('in_progress');
  });

  it('should return empty array when filtering by non-existent project', async () => {
    // Create test data but use different project ID for filter
    const project = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project',
      })
      .returning()
      .execute();

    const mergeRequest = await db.insert(mergeRequestsTable)
      .values({
        project_id: project[0].id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test description',
        source_branch: 'feature/test',
        target_branch: 'main',
        author_name: 'Test Author',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1',
      })
      .returning()
      .execute();

    await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest[0].id,
        status: 'pending',
      })
      .returning()
      .execute();

    // Filter by non-existent project ID
    const result = await getReviewSessions(999);

    expect(result).toEqual([]);
  });

  it('should handle multiple review sessions for same project', async () => {
    // Create test project
    const project = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project',
      })
      .returning()
      .execute();

    // Create multiple merge requests
    const mergeRequest1 = await db.insert(mergeRequestsTable)
      .values({
        project_id: project[0].id,
        gitlab_mr_id: 101,
        gitlab_mr_iid: 1,
        title: 'First MR',
        description: 'First description',
        source_branch: 'feature/first',
        target_branch: 'main',
        author_name: 'Author One',
        author_username: 'author1',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1',
      })
      .returning()
      .execute();

    const mergeRequest2 = await db.insert(mergeRequestsTable)
      .values({
        project_id: project[0].id,
        gitlab_mr_id: 102,
        gitlab_mr_iid: 2,
        title: 'Second MR',
        description: 'Second description',
        source_branch: 'feature/second',
        target_branch: 'main',
        author_name: 'Author Two',
        author_username: 'author2',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/2',
      })
      .returning()
      .execute();

    // Create review sessions for both merge requests
    await db.insert(codeReviewSessionsTable)
      .values([
        {
          merge_request_id: mergeRequest1[0].id,
          status: 'completed',
          completed_at: new Date(),
        },
        {
          merge_request_id: mergeRequest2[0].id,
          status: 'pending',
        },
        {
          merge_request_id: mergeRequest1[0].id,
          status: 'failed',
          error_message: 'Test error',
        },
      ])
      .execute();

    const result = await getReviewSessions(project[0].id);

    expect(result).toHaveLength(3);
    
    // Verify we have sessions with different statuses
    const statuses = result.map(session => session.status);
    expect(statuses).toContain('completed');
    expect(statuses).toContain('pending');
    expect(statuses).toContain('failed');

    // Verify one session has error message
    const failedSession = result.find(session => session.status === 'failed');
    expect(failedSession?.error_message).toEqual('Test error');
  });
});