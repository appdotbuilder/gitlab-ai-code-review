import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable, mergeRequestsTable, codeReviewSessionsTable, reviewFindingsTable } from '../db/schema';
import { type UpdateReviewFindingInput, type CreateProjectInput, type CreateMergeRequestInput, type CreateCodeReviewSessionInput, type CreateReviewFindingInput } from '../schema';
import { updateReviewFinding } from '../handlers/update_review_finding';
import { eq } from 'drizzle-orm';

describe('updateReviewFinding', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let testProjectId: number;
  let testMergeRequestId: number;
  let testReviewSessionId: number;
  let testFindingId: number;

  beforeEach(async () => {
    // Create prerequisite test data
    
    // Create project
    const projectInput: CreateProjectInput = {
      gitlab_project_id: 12345,
      name: 'Test Project',
      web_url: 'https://gitlab.com/test/project'
    };

    const projectResult = await db.insert(projectsTable)
      .values(projectInput)
      .returning()
      .execute();
    testProjectId = projectResult[0].id;

    // Create merge request
    const mergeRequestInput: CreateMergeRequestInput = {
      project_id: testProjectId,
      gitlab_mr_id: 100,
      gitlab_mr_iid: 1,
      title: 'Test MR',
      description: 'Test merge request',
      source_branch: 'feature/test',
      target_branch: 'main',
      author_name: 'Test Author',
      author_username: 'testuser',
      web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
    };

    const mergeRequestResult = await db.insert(mergeRequestsTable)
      .values(mergeRequestInput)
      .returning()
      .execute();
    testMergeRequestId = mergeRequestResult[0].id;

    // Create review session
    const reviewSessionInput: CreateCodeReviewSessionInput = {
      merge_request_id: testMergeRequestId
    };

    const reviewSessionResult = await db.insert(codeReviewSessionsTable)
      .values(reviewSessionInput)
      .returning()
      .execute();
    testReviewSessionId = reviewSessionResult[0].id;

    // Create review finding
    const findingInput: CreateReviewFindingInput = {
      review_session_id: testReviewSessionId,
      type: 'bug',
      severity: 'high',
      title: 'Test Finding',
      description: 'This is a test finding',
      file_path: 'src/test.js',
      line_number: 42,
      suggestion: 'Fix the issue',
      ai_confidence: 0.85
    };

    const findingResult = await db.insert(reviewFindingsTable)
      .values({
        ...findingInput,
        ai_confidence: findingInput.ai_confidence.toString() // Convert to string for numeric column
      })
      .returning()
      .execute();
    testFindingId = findingResult[0].id;
  });

  it('should update review finding with gitlab_comment_id', async () => {
    const input: UpdateReviewFindingInput = {
      id: testFindingId,
      gitlab_comment_id: 999
    };

    const result = await updateReviewFinding(input);

    // Verify returned data
    expect(result.id).toEqual(testFindingId);
    expect(result.gitlab_comment_id).toEqual(999);
    expect(result.review_session_id).toEqual(testReviewSessionId);
    expect(result.type).toEqual('bug');
    expect(result.severity).toEqual('high');
    expect(result.title).toEqual('Test Finding');
    expect(result.description).toEqual('This is a test finding');
    expect(result.file_path).toEqual('src/test.js');
    expect(result.line_number).toEqual(42);
    expect(result.suggestion).toEqual('Fix the issue');
    expect(result.ai_confidence).toEqual(0.85);
    expect(typeof result.ai_confidence).toEqual('number');
    expect(result.updated_at).toBeInstanceOf(Date);
    expect(result.created_at).toBeInstanceOf(Date);
  });

  it('should save updated finding to database', async () => {
    const input: UpdateReviewFindingInput = {
      id: testFindingId,
      gitlab_comment_id: 777
    };

    const result = await updateReviewFinding(input);

    // Query database to verify update
    const findings = await db.select()
      .from(reviewFindingsTable)
      .where(eq(reviewFindingsTable.id, testFindingId))
      .execute();

    expect(findings).toHaveLength(1);
    const finding = findings[0];
    expect(finding.id).toEqual(testFindingId);
    expect(finding.gitlab_comment_id).toEqual(777);
    expect(finding.updated_at).toBeInstanceOf(Date);
    expect(finding.updated_at.getTime()).toBeGreaterThan(finding.created_at.getTime());
    expect(parseFloat(finding.ai_confidence)).toEqual(0.85);
  });

  it('should handle null gitlab_comment_id', async () => {
    const input: UpdateReviewFindingInput = {
      id: testFindingId,
      gitlab_comment_id: undefined // This should result in null
    };

    const result = await updateReviewFinding(input);

    expect(result.gitlab_comment_id).toBeNull();
    expect(result.id).toEqual(testFindingId);
  });

  it('should update updated_at timestamp', async () => {
    // Get original timestamps
    const originalFinding = await db.select()
      .from(reviewFindingsTable)
      .where(eq(reviewFindingsTable.id, testFindingId))
      .execute();

    const originalUpdatedAt = originalFinding[0].updated_at;

    // Wait a small amount to ensure timestamp difference
    await new Promise(resolve => setTimeout(resolve, 10));

    const input: UpdateReviewFindingInput = {
      id: testFindingId,
      gitlab_comment_id: 555
    };

    const result = await updateReviewFinding(input);

    expect(result.updated_at).toBeInstanceOf(Date);
    expect(result.updated_at.getTime()).toBeGreaterThan(originalUpdatedAt.getTime());
  });

  it('should throw error when finding does not exist', async () => {
    const input: UpdateReviewFindingInput = {
      id: 99999, // Non-existent ID
      gitlab_comment_id: 123
    };

    expect(updateReviewFinding(input)).rejects.toThrow(/Review finding with ID 99999 not found/);
  });

  it('should preserve all original field values when updating', async () => {
    const input: UpdateReviewFindingInput = {
      id: testFindingId,
      gitlab_comment_id: 444
    };

    const result = await updateReviewFinding(input);

    // Verify all original fields are preserved
    expect(result.review_session_id).toEqual(testReviewSessionId);
    expect(result.type).toEqual('bug');
    expect(result.severity).toEqual('high');
    expect(result.title).toEqual('Test Finding');
    expect(result.description).toEqual('This is a test finding');
    expect(result.file_path).toEqual('src/test.js');
    expect(result.line_number).toEqual(42);
    expect(result.suggestion).toEqual('Fix the issue');
    expect(result.ai_confidence).toEqual(0.85);

    // Only these fields should be updated
    expect(result.gitlab_comment_id).toEqual(444);
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should handle finding with null optional fields', async () => {
    // Create finding with null optional fields
    const findingInput: CreateReviewFindingInput = {
      review_session_id: testReviewSessionId,
      type: 'style',
      severity: 'low',
      title: 'Style Issue',
      description: 'Minor style issue',
      file_path: null,
      line_number: null,
      suggestion: null,
      ai_confidence: 0.60
    };

    const findingResult = await db.insert(reviewFindingsTable)
      .values({
        ...findingInput,
        ai_confidence: findingInput.ai_confidence.toString()
      })
      .returning()
      .execute();

    const nullFieldsFindingId = findingResult[0].id;

    const input: UpdateReviewFindingInput = {
      id: nullFieldsFindingId,
      gitlab_comment_id: 888
    };

    const result = await updateReviewFinding(input);

    expect(result.id).toEqual(nullFieldsFindingId);
    expect(result.gitlab_comment_id).toEqual(888);
    expect(result.file_path).toBeNull();
    expect(result.line_number).toBeNull();
    expect(result.suggestion).toBeNull();
    expect(result.ai_confidence).toEqual(0.60);
    expect(typeof result.ai_confidence).toEqual('number');
  });
});