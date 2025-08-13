import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable, mergeRequestsTable, codeReviewSessionsTable, reviewFindingsTable } from '../db/schema';
import { getReviewFindings } from '../handlers/get_review_findings';

describe('getReviewFindings', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array when no findings exist for session', async () => {
    // Create test project, merge request, and review session
    const [project] = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();

    const [mergeRequest] = await db.insert(mergeRequestsTable)
      .values({
        project_id: project.id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test merge request',
        source_branch: 'feature/test',
        target_branch: 'main',
        author_name: 'Test User',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    const [reviewSession] = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id
      })
      .returning()
      .execute();

    const result = await getReviewFindings(reviewSession.id);

    expect(result).toEqual([]);
  });

  it('should return findings for a specific session', async () => {
    // Create test project, merge request, and review session
    const [project] = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();

    const [mergeRequest] = await db.insert(mergeRequestsTable)
      .values({
        project_id: project.id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test merge request',
        source_branch: 'feature/test',
        target_branch: 'main',
        author_name: 'Test User',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    const [reviewSession] = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id
      })
      .returning()
      .execute();

    // Create test findings
    await db.insert(reviewFindingsTable)
      .values([
        {
          review_session_id: reviewSession.id,
          type: 'bug',
          severity: 'high',
          title: 'Memory leak detected',
          description: 'Potential memory leak in loop',
          file_path: 'src/main.js',
          line_number: 42,
          suggestion: 'Use proper cleanup',
          ai_confidence: '0.95'
        },
        {
          review_session_id: reviewSession.id,
          type: 'style',
          severity: 'low',
          title: 'Formatting issue',
          description: 'Missing semicolon',
          file_path: 'src/utils.js',
          line_number: 10,
          suggestion: 'Add semicolon',
          ai_confidence: '0.80'
        }
      ])
      .execute();

    const result = await getReviewFindings(reviewSession.id);

    expect(result).toHaveLength(2);
    expect(result[0].type).toEqual('bug');
    expect(result[0].severity).toEqual('high');
    expect(result[0].title).toEqual('Memory leak detected');
    expect(result[0].file_path).toEqual('src/main.js');
    expect(result[0].line_number).toEqual(42);
    expect(result[0].ai_confidence).toEqual(0.95); // Numeric conversion
    expect(typeof result[0].ai_confidence).toBe('number');
    expect(result[0].created_at).toBeInstanceOf(Date);

    expect(result[1].type).toEqual('style');
    expect(result[1].severity).toEqual('low');
    expect(result[1].ai_confidence).toEqual(0.80); // Numeric conversion
    expect(typeof result[1].ai_confidence).toBe('number');
  });

  it('should order findings by severity (critical > high > medium > low) then by creation date', async () => {
    // Create test project, merge request, and review session
    const [project] = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();

    const [mergeRequest] = await db.insert(mergeRequestsTable)
      .values({
        project_id: project.id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test merge request',
        source_branch: 'feature/test',
        target_branch: 'main',
        author_name: 'Test User',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    const [reviewSession] = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id
      })
      .returning()
      .execute();

    // Create findings with different severities (inserted in non-severity order)
    await db.insert(reviewFindingsTable)
      .values([
        {
          review_session_id: reviewSession.id,
          type: 'style',
          severity: 'low',
          title: 'Low severity finding',
          description: 'Low priority issue',
          ai_confidence: '0.70'
        },
        {
          review_session_id: reviewSession.id,
          type: 'security',
          severity: 'critical',
          title: 'Critical security issue',
          description: 'SQL injection vulnerability',
          ai_confidence: '0.99'
        },
        {
          review_session_id: reviewSession.id,
          type: 'performance',
          severity: 'medium',
          title: 'Performance issue',
          description: 'Inefficient algorithm',
          ai_confidence: '0.85'
        },
        {
          review_session_id: reviewSession.id,
          type: 'bug',
          severity: 'high',
          title: 'High severity bug',
          description: 'Null pointer exception',
          ai_confidence: '0.90'
        }
      ])
      .execute();

    const result = await getReviewFindings(reviewSession.id);

    expect(result).toHaveLength(4);
    // Should be ordered by severity: critical, high, medium, low
    expect(result[0].severity).toEqual('critical');
    expect(result[1].severity).toEqual('high');
    expect(result[2].severity).toEqual('medium');
    expect(result[3].severity).toEqual('low');

    // Verify all findings are converted properly
    result.forEach(finding => {
      expect(typeof finding.ai_confidence).toBe('number');
      expect(finding.created_at).toBeInstanceOf(Date);
    });
  });

  it('should only return findings for the specified session', async () => {
    // Create test project and merge requests
    const [project] = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();

    const [mergeRequest1] = await db.insert(mergeRequestsTable)
      .values({
        project_id: project.id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR 1',
        description: 'Test merge request 1',
        source_branch: 'feature/test1',
        target_branch: 'main',
        author_name: 'Test User',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    const [mergeRequest2] = await db.insert(mergeRequestsTable)
      .values({
        project_id: project.id,
        gitlab_mr_id: 789,
        gitlab_mr_iid: 2,
        title: 'Test MR 2',
        description: 'Test merge request 2',
        source_branch: 'feature/test2',
        target_branch: 'main',
        author_name: 'Test User',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/2'
      })
      .returning()
      .execute();

    // Create two review sessions
    const [reviewSession1] = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest1.id
      })
      .returning()
      .execute();

    const [reviewSession2] = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest2.id
      })
      .returning()
      .execute();

    // Create findings for both sessions
    await db.insert(reviewFindingsTable)
      .values([
        {
          review_session_id: reviewSession1.id,
          type: 'bug',
          severity: 'high',
          title: 'Finding for session 1',
          description: 'Bug in session 1',
          ai_confidence: '0.90'
        },
        {
          review_session_id: reviewSession2.id,
          type: 'style',
          severity: 'low',
          title: 'Finding for session 2',
          description: 'Style issue in session 2',
          ai_confidence: '0.70'
        }
      ])
      .execute();

    // Get findings for session 1 only
    const result = await getReviewFindings(reviewSession1.id);

    expect(result).toHaveLength(1);
    expect(result[0].title).toEqual('Finding for session 1');
    expect(result[0].review_session_id).toEqual(reviewSession1.id);
  });

  it('should handle findings with nullable fields correctly', async () => {
    // Create test project, merge request, and review session
    const [project] = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();

    const [mergeRequest] = await db.insert(mergeRequestsTable)
      .values({
        project_id: project.id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test merge request',
        source_branch: 'feature/test',
        target_branch: 'main',
        author_name: 'Test User',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    const [reviewSession] = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id
      })
      .returning()
      .execute();

    // Create finding with nullable fields set to null
    await db.insert(reviewFindingsTable)
      .values({
        review_session_id: reviewSession.id,
        type: 'documentation',
        severity: 'medium',
        title: 'General documentation issue',
        description: 'Missing documentation',
        file_path: null, // Nullable
        line_number: null, // Nullable
        suggestion: null, // Nullable
        ai_confidence: '0.75',
        gitlab_comment_id: null // Nullable
      })
      .execute();

    const result = await getReviewFindings(reviewSession.id);

    expect(result).toHaveLength(1);
    expect(result[0].file_path).toBeNull();
    expect(result[0].line_number).toBeNull();
    expect(result[0].suggestion).toBeNull();
    expect(result[0].gitlab_comment_id).toBeNull();
    expect(result[0].ai_confidence).toEqual(0.75);
    expect(typeof result[0].ai_confidence).toBe('number');
  });
});