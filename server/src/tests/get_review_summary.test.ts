import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { 
  projectsTable, 
  mergeRequestsTable, 
  codeReviewSessionsTable,
  reviewFindingsTable,
  documentationEntriesTable
} from '../db/schema';
import { getReviewSummary } from '../handlers/get_review_summary';

describe('getReviewSummary', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return review summary for session with no findings or documentation', async () => {
    // Create prerequisite data
    const project = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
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
        author_name: 'John Doe',
        author_username: 'johndoe',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    const reviewSession = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest[0].id,
        status: 'completed',
        completed_at: new Date()
      })
      .returning()
      .execute();

    const result = await getReviewSummary(reviewSession[0].id);

    expect(result.session_id).toEqual(reviewSession[0].id);
    expect(result.merge_request.id).toEqual(mergeRequest[0].id);
    expect(result.merge_request.title).toEqual('Test MR');
    expect(result.merge_request.description).toEqual('Test description');
    expect(result.merge_request.source_branch).toEqual('feature/test');
    expect(result.merge_request.target_branch).toEqual('main');
    expect(result.merge_request.author_name).toEqual('John Doe');
    expect(result.merge_request.author_username).toEqual('johndoe');
    expect(result.merge_request.web_url).toEqual('https://gitlab.com/test/project/-/merge_requests/1');
    expect(result.total_findings).toEqual(0);
    expect(result.findings_by_type).toEqual({});
    expect(result.findings_by_severity).toEqual({});
    expect(result.documentation_entries).toEqual(0);
    expect(result.status).toEqual('completed');
    expect(result.completed_at).toBeInstanceOf(Date);
  });

  it('should return review summary with findings and documentation counts', async () => {
    // Create prerequisite data
    const project = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();

    const mergeRequest = await db.insert(mergeRequestsTable)
      .values({
        project_id: project[0].id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: null,
        source_branch: 'feature/test',
        target_branch: 'main',
        author_name: 'Jane Doe',
        author_username: 'janedoe',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    const reviewSession = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest[0].id,
        status: 'completed',
        completed_at: new Date()
      })
      .returning()
      .execute();

    // Create various findings
    await db.insert(reviewFindingsTable)
      .values([
        {
          review_session_id: reviewSession[0].id,
          type: 'bug',
          severity: 'high',
          title: 'Critical Bug',
          description: 'This is a critical bug',
          ai_confidence: '0.95'
        },
        {
          review_session_id: reviewSession[0].id,
          type: 'bug',
          severity: 'medium',
          title: 'Another Bug',
          description: 'Another bug description',
          ai_confidence: '0.85'
        },
        {
          review_session_id: reviewSession[0].id,
          type: 'style',
          severity: 'low',
          title: 'Style Issue',
          description: 'Code style issue',
          ai_confidence: '0.75'
        },
        {
          review_session_id: reviewSession[0].id,
          type: 'performance',
          severity: 'high',
          title: 'Performance Issue',
          description: 'Performance problem',
          ai_confidence: '0.90'
        }
      ])
      .execute();

    // Create documentation entries
    await db.insert(documentationEntriesTable)
      .values([
        {
          review_session_id: reviewSession[0].id,
          content: 'README update needed',
          doc_type: 'readme'
        },
        {
          review_session_id: reviewSession[0].id,
          content: 'API documentation',
          doc_type: 'api_docs'
        },
        {
          review_session_id: reviewSession[0].id,
          content: 'Code comments needed',
          doc_type: 'code_comments'
        }
      ])
      .execute();

    const result = await getReviewSummary(reviewSession[0].id);

    expect(result.session_id).toEqual(reviewSession[0].id);
    expect(result.merge_request.id).toEqual(mergeRequest[0].id);
    expect(result.merge_request.title).toEqual('Test MR');
    expect(result.merge_request.description).toBeNull();
    expect(result.merge_request.author_name).toEqual('Jane Doe');
    expect(result.merge_request.author_username).toEqual('janedoe');
    expect(result.total_findings).toEqual(4);
    expect(result.findings_by_type).toEqual({
      'bug': 2,
      'style': 1,
      'performance': 1
    });
    expect(result.findings_by_severity).toEqual({
      'high': 2,
      'medium': 1,
      'low': 1
    });
    expect(result.documentation_entries).toEqual(3);
    expect(result.status).toEqual('completed');
  });

  it('should handle pending review sessions correctly', async () => {
    // Create prerequisite data
    const project = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 789,
        name: 'Pending Project',
        web_url: 'https://gitlab.com/pending/project'
      })
      .returning()
      .execute();

    const mergeRequest = await db.insert(mergeRequestsTable)
      .values({
        project_id: project[0].id,
        gitlab_mr_id: 999,
        gitlab_mr_iid: 2,
        title: 'Pending MR',
        description: 'Still in progress',
        source_branch: 'feature/pending',
        target_branch: 'develop',
        author_name: 'Bob Smith',
        author_username: 'bobsmith',
        web_url: 'https://gitlab.com/pending/project/-/merge_requests/2'
      })
      .returning()
      .execute();

    const reviewSession = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest[0].id,
        status: 'pending'
      })
      .returning()
      .execute();

    const result = await getReviewSummary(reviewSession[0].id);

    expect(result.session_id).toEqual(reviewSession[0].id);
    expect(result.merge_request.title).toEqual('Pending MR');
    expect(result.merge_request.description).toEqual('Still in progress');
    expect(result.merge_request.source_branch).toEqual('feature/pending');
    expect(result.merge_request.target_branch).toEqual('develop');
    expect(result.merge_request.author_name).toEqual('Bob Smith');
    expect(result.total_findings).toEqual(0);
    expect(result.findings_by_type).toEqual({});
    expect(result.findings_by_severity).toEqual({});
    expect(result.documentation_entries).toEqual(0);
    expect(result.status).toEqual('pending');
    expect(result.completed_at).toBeNull();
  });

  it('should throw error when review session does not exist', async () => {
    const nonExistentId = 99999;
    
    await expect(getReviewSummary(nonExistentId))
      .rejects
      .toThrow(/Review session with id 99999 not found/i);
  });

  it('should handle complex findings distribution correctly', async () => {
    // Create prerequisite data
    const project = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 555,
        name: 'Complex Project',
        web_url: 'https://gitlab.com/complex/project'
      })
      .returning()
      .execute();

    const mergeRequest = await db.insert(mergeRequestsTable)
      .values({
        project_id: project[0].id,
        gitlab_mr_id: 777,
        gitlab_mr_iid: 3,
        title: 'Complex MR',
        description: 'Complex merge request with many findings',
        source_branch: 'feature/complex',
        target_branch: 'main',
        author_name: 'Alice Johnson',
        author_username: 'alicejohnson',
        web_url: 'https://gitlab.com/complex/project/-/merge_requests/3'
      })
      .returning()
      .execute();

    const reviewSession = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest[0].id,
        status: 'completed',
        completed_at: new Date()
      })
      .returning()
      .execute();

    // Create diverse findings
    await db.insert(reviewFindingsTable)
      .values([
        // Multiple security issues with different severities
        {
          review_session_id: reviewSession[0].id,
          type: 'security',
          severity: 'critical',
          title: 'Critical Security Issue 1',
          description: 'Critical security vulnerability',
          ai_confidence: '0.98'
        },
        {
          review_session_id: reviewSession[0].id,
          type: 'security',
          severity: 'critical',
          title: 'Critical Security Issue 2',
          description: 'Another critical security vulnerability',
          ai_confidence: '0.97'
        },
        {
          review_session_id: reviewSession[0].id,
          type: 'security',
          severity: 'high',
          title: 'High Security Issue',
          description: 'High priority security issue',
          ai_confidence: '0.92'
        },
        // Performance and documentation issues
        {
          review_session_id: reviewSession[0].id,
          type: 'performance',
          severity: 'medium',
          title: 'Performance Improvement',
          description: 'Could be optimized',
          ai_confidence: '0.80'
        },
        {
          review_session_id: reviewSession[0].id,
          type: 'documentation',
          severity: 'low',
          title: 'Missing Documentation',
          description: 'Function needs documentation',
          ai_confidence: '0.85'
        }
      ])
      .execute();

    const result = await getReviewSummary(reviewSession[0].id);

    expect(result.total_findings).toEqual(5);
    expect(result.findings_by_type).toEqual({
      'security': 3,
      'performance': 1,
      'documentation': 1
    });
    expect(result.findings_by_severity).toEqual({
      'critical': 2,
      'high': 1,
      'medium': 1,
      'low': 1
    });
    expect(result.documentation_entries).toEqual(0); // No doc entries, only doc findings
    expect(result.status).toEqual('completed');
  });
});