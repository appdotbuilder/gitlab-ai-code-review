import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable, mergeRequestsTable, codeReviewSessionsTable, reviewFindingsTable } from '../db/schema';
import { type CreateReviewFindingInput } from '../schema';
import { createReviewFinding } from '../handlers/create_review_finding';
import { eq } from 'drizzle-orm';

describe('createReviewFinding', () => {
  let testProjectId: number;
  let testMergeRequestId: number;
  let testReviewSessionId: number;

  beforeEach(async () => {
    await createDB();
    
    // Create prerequisite data: project
    const projectResult = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.com/test/project'
      })
      .returning()
      .execute();
    testProjectId = projectResult[0].id;

    // Create prerequisite data: merge request
    const mergeRequestResult = await db.insert(mergeRequestsTable)
      .values({
        project_id: testProjectId,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test merge request',
        source_branch: 'feature/test',
        target_branch: 'main',
        author_name: 'Test Author',
        author_username: 'testuser',
        web_url: 'https://gitlab.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();
    testMergeRequestId = mergeRequestResult[0].id;

    // Create prerequisite data: code review session
    const reviewSessionResult = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: testMergeRequestId,
        status: 'in_progress'
      })
      .returning()
      .execute();
    testReviewSessionId = reviewSessionResult[0].id;
  });

  afterEach(resetDB);

  const testInput: CreateReviewFindingInput = {
    review_session_id: 0, // Will be set in tests
    type: 'bug',
    severity: 'medium',
    title: 'Potential null pointer exception',
    description: 'Variable could be null before usage',
    file_path: 'src/utils/helper.ts',
    line_number: 42,
    suggestion: 'Add null check before accessing property',
    ai_confidence: 0.85
  };

  it('should create a review finding', async () => {
    const input = { ...testInput, review_session_id: testReviewSessionId };
    const result = await createReviewFinding(input);

    // Basic field validation
    expect(result.id).toBeDefined();
    expect(result.review_session_id).toEqual(testReviewSessionId);
    expect(result.type).toEqual('bug');
    expect(result.severity).toEqual('medium');
    expect(result.title).toEqual('Potential null pointer exception');
    expect(result.description).toEqual(input.description);
    expect(result.file_path).toEqual('src/utils/helper.ts');
    expect(result.line_number).toEqual(42);
    expect(result.suggestion).toEqual(input.suggestion);
    expect(result.ai_confidence).toEqual(0.85);
    expect(typeof result.ai_confidence).toEqual('number');
    expect(result.gitlab_comment_id).toBeNull();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should save review finding to database', async () => {
    const input = { ...testInput, review_session_id: testReviewSessionId };
    const result = await createReviewFinding(input);

    // Query the database to verify the record was saved
    const findings = await db.select()
      .from(reviewFindingsTable)
      .where(eq(reviewFindingsTable.id, result.id))
      .execute();

    expect(findings).toHaveLength(1);
    const finding = findings[0];
    expect(finding.review_session_id).toEqual(testReviewSessionId);
    expect(finding.type).toEqual('bug');
    expect(finding.severity).toEqual('medium');
    expect(finding.title).toEqual('Potential null pointer exception');
    expect(parseFloat(finding.ai_confidence)).toEqual(0.85);
    expect(finding.created_at).toBeInstanceOf(Date);
  });

  it('should handle different review types', async () => {
    const types = ['style', 'bug', 'performance', 'security', 'documentation'] as const;
    
    for (const type of types) {
      const input = { 
        ...testInput, 
        review_session_id: testReviewSessionId,
        type,
        title: `Test ${type} finding`
      };
      const result = await createReviewFinding(input);
      expect(result.type).toEqual(type);
      expect(result.title).toEqual(`Test ${type} finding`);
    }
  });

  it('should handle different severity levels', async () => {
    const severities = ['low', 'medium', 'high', 'critical'] as const;
    
    for (const severity of severities) {
      const input = { 
        ...testInput, 
        review_session_id: testReviewSessionId,
        severity,
        title: `Test ${severity} finding`
      };
      const result = await createReviewFinding(input);
      expect(result.severity).toEqual(severity);
      expect(result.title).toEqual(`Test ${severity} finding`);
    }
  });

  it('should handle nullable fields correctly', async () => {
    const input: CreateReviewFindingInput = {
      review_session_id: testReviewSessionId,
      type: 'documentation',
      severity: 'low',
      title: 'Missing documentation',
      description: 'Function lacks proper documentation',
      file_path: null,
      line_number: null,
      suggestion: null,
      ai_confidence: 0.95
    };

    const result = await createReviewFinding(input);

    expect(result.file_path).toBeNull();
    expect(result.line_number).toBeNull();
    expect(result.suggestion).toBeNull();
    expect(result.gitlab_comment_id).toBeNull();
    expect(result.title).toEqual('Missing documentation');
    expect(result.ai_confidence).toEqual(0.95);
  });

  it('should handle confidence values at boundaries', async () => {
    // Test minimum confidence (0.0)
    const minInput = { 
      ...testInput, 
      review_session_id: testReviewSessionId,
      ai_confidence: 0.0,
      title: 'Low confidence finding'
    };
    const minResult = await createReviewFinding(minInput);
    expect(minResult.ai_confidence).toEqual(0.0);

    // Test maximum confidence (1.0)
    const maxInput = { 
      ...testInput, 
      review_session_id: testReviewSessionId,
      ai_confidence: 1.0,
      title: 'High confidence finding'
    };
    const maxResult = await createReviewFinding(maxInput);
    expect(maxResult.ai_confidence).toEqual(1.0);
  });

  it('should throw error when review session does not exist', async () => {
    const nonExistentSessionId = 99999;
    const input = { ...testInput, review_session_id: nonExistentSessionId };

    await expect(createReviewFinding(input)).rejects.toThrow(/Review session with id 99999 not found/i);
  });

  it('should create multiple findings for same session', async () => {
    const finding1Input = { 
      ...testInput, 
      review_session_id: testReviewSessionId,
      title: 'First finding',
      file_path: 'src/file1.ts'
    };
    const finding2Input = { 
      ...testInput, 
      review_session_id: testReviewSessionId,
      title: 'Second finding',
      file_path: 'src/file2.ts',
      type: 'performance' as const
    };

    const result1 = await createReviewFinding(finding1Input);
    const result2 = await createReviewFinding(finding2Input);

    expect(result1.id).not.toEqual(result2.id);
    expect(result1.review_session_id).toEqual(testReviewSessionId);
    expect(result2.review_session_id).toEqual(testReviewSessionId);
    expect(result1.title).toEqual('First finding');
    expect(result2.title).toEqual('Second finding');
    expect(result1.type).toEqual('bug');
    expect(result2.type).toEqual('performance');
  });
});