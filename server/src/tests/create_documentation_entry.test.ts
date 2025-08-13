import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { documentationEntriesTable, codeReviewSessionsTable, mergeRequestsTable, projectsTable } from '../db/schema';
import { type CreateDocumentationEntryInput } from '../schema';
import { createDocumentationEntry } from '../handlers/create_documentation_entry';
import { eq } from 'drizzle-orm';

describe('createDocumentationEntry', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  // Helper function to create prerequisite data
  const createPrerequisiteData = async () => {
    // Create project
    const projectResult = await db.insert(projectsTable)
      .values({
        gitlab_project_id: 123,
        name: 'Test Project',
        web_url: 'https://gitlab.example.com/test/project'
      })
      .returning()
      .execute();

    // Create merge request
    const mrResult = await db.insert(mergeRequestsTable)
      .values({
        project_id: projectResult[0].id,
        gitlab_mr_id: 456,
        gitlab_mr_iid: 1,
        title: 'Test MR',
        description: 'Test merge request',
        source_branch: 'feature-branch',
        target_branch: 'main',
        author_name: 'Test Author',
        author_username: 'testauthor',
        web_url: 'https://gitlab.example.com/test/project/-/merge_requests/1'
      })
      .returning()
      .execute();

    // Create review session
    const sessionResult = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mrResult[0].id,
        status: 'in_progress'
      })
      .returning()
      .execute();

    return {
      project: projectResult[0],
      mergeRequest: mrResult[0],
      reviewSession: sessionResult[0]
    };
  };

  it('should create a documentation entry', async () => {
    const { reviewSession } = await createPrerequisiteData();

    const testInput: CreateDocumentationEntryInput = {
      review_session_id: reviewSession.id,
      content: '# API Documentation\n\nThis module provides authentication functionality.',
      doc_type: 'api_docs',
      file_path: 'docs/auth.md'
    };

    const result = await createDocumentationEntry(testInput);

    // Basic field validation
    expect(result.review_session_id).toEqual(reviewSession.id);
    expect(result.content).toEqual(testInput.content);
    expect(result.doc_type).toEqual('api_docs');
    expect(result.file_path).toEqual('docs/auth.md');
    expect(result.id).toBeDefined();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should save documentation entry to database', async () => {
    const { reviewSession } = await createPrerequisiteData();

    const testInput: CreateDocumentationEntryInput = {
      review_session_id: reviewSession.id,
      content: '# README\n\nProject overview and setup instructions.',
      doc_type: 'readme',
      file_path: null
    };

    const result = await createDocumentationEntry(testInput);

    // Query database to verify the entry was saved
    const docEntries = await db.select()
      .from(documentationEntriesTable)
      .where(eq(documentationEntriesTable.id, result.id))
      .execute();

    expect(docEntries).toHaveLength(1);
    expect(docEntries[0].review_session_id).toEqual(reviewSession.id);
    expect(docEntries[0].content).toEqual(testInput.content);
    expect(docEntries[0].doc_type).toEqual('readme');
    expect(docEntries[0].file_path).toBeNull();
    expect(docEntries[0].created_at).toBeInstanceOf(Date);
    expect(docEntries[0].updated_at).toBeInstanceOf(Date);
  });

  it('should handle different documentation types', async () => {
    const { reviewSession } = await createPrerequisiteData();

    const testCases = [
      {
        content: '// Function documentation\n// This function handles user auth',
        doc_type: 'code_comments' as const,
        file_path: 'src/auth.ts'
      },
      {
        content: '# Architecture Overview\n\nSystem design and components.',
        doc_type: 'architecture' as const,
        file_path: 'docs/architecture.md'
      }
    ];

    for (const testCase of testCases) {
      const input: CreateDocumentationEntryInput = {
        review_session_id: reviewSession.id,
        ...testCase
      };

      const result = await createDocumentationEntry(input);

      expect(result.doc_type).toEqual(testCase.doc_type);
      expect(result.content).toEqual(testCase.content);
      expect(result.file_path).toEqual(testCase.file_path);
    }
  });

  it('should handle null file_path', async () => {
    const { reviewSession } = await createPrerequisiteData();

    const testInput: CreateDocumentationEntryInput = {
      review_session_id: reviewSession.id,
      content: 'General documentation without specific file location.',
      doc_type: 'readme',
      file_path: null
    };

    const result = await createDocumentationEntry(testInput);

    expect(result.file_path).toBeNull();
    expect(result.content).toEqual(testInput.content);
    expect(result.doc_type).toEqual('readme');
  });

  it('should throw error when review session does not exist', async () => {
    const nonExistentSessionId = 99999;

    const testInput: CreateDocumentationEntryInput = {
      review_session_id: nonExistentSessionId,
      content: 'Documentation content',
      doc_type: 'readme',
      file_path: 'README.md'
    };

    await expect(createDocumentationEntry(testInput)).rejects.toThrow(
      /Review session with ID 99999 not found/i
    );
  });

  it('should create multiple documentation entries for same session', async () => {
    const { reviewSession } = await createPrerequisiteData();

    const entries = [
      {
        content: 'API documentation',
        doc_type: 'api_docs' as const,
        file_path: 'api.md'
      },
      {
        content: 'Code comments',
        doc_type: 'code_comments' as const,
        file_path: 'src/main.ts'
      }
    ];

    const results = [];
    for (const entry of entries) {
      const input: CreateDocumentationEntryInput = {
        review_session_id: reviewSession.id,
        ...entry
      };
      results.push(await createDocumentationEntry(input));
    }

    // Verify both entries were created
    expect(results).toHaveLength(2);
    expect(results[0].doc_type).toEqual('api_docs');
    expect(results[1].doc_type).toEqual('code_comments');

    // Verify in database
    const allEntries = await db.select()
      .from(documentationEntriesTable)
      .where(eq(documentationEntriesTable.review_session_id, reviewSession.id))
      .execute();

    expect(allEntries).toHaveLength(2);
  });
});