import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { 
  projectsTable, 
  mergeRequestsTable, 
  codeReviewSessionsTable, 
  documentationEntriesTable 
} from '../db/schema';
import { getDocumentationEntries } from '../handlers/get_documentation_entries';

// Test data setup
const testProject = {
  gitlab_project_id: 1001,
  name: 'Test Project',
  web_url: 'https://gitlab.example.com/test/project'
};

const testMergeRequest = {
  gitlab_mr_id: 2001,
  gitlab_mr_iid: 1,
  title: 'Test MR',
  description: 'Test merge request',
  source_branch: 'feature/test',
  target_branch: 'main',
  author_name: 'Test Author',
  author_username: 'testuser',
  web_url: 'https://gitlab.example.com/test/project/-/merge_requests/1'
};

const testSession = {
  status: 'completed' as const,
  started_at: new Date(),
  completed_at: new Date()
};

const testDocumentationEntries = [
  {
    content: 'This is a README update explaining the new feature.',
    doc_type: 'readme' as const,
    file_path: 'README.md'
  },
  {
    content: 'API endpoint documentation for the new service.',
    doc_type: 'api_docs' as const,
    file_path: 'docs/api.md'
  },
  {
    content: 'Code comments explaining complex algorithm.',
    doc_type: 'code_comments' as const,
    file_path: 'src/algorithm.ts'
  },
  {
    content: 'Architecture overview of the new microservice.',
    doc_type: 'architecture' as const,
    file_path: null
  },
  {
    content: 'Additional API documentation for webhooks.',
    doc_type: 'api_docs' as const,
    file_path: 'docs/webhooks.md'
  }
];

describe('getDocumentationEntries', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array for non-existent session', async () => {
    const result = await getDocumentationEntries(999);
    expect(result).toEqual([]);
  });

  it('should return empty array for session with no documentation entries', async () => {
    // Create project, MR, and session but no documentation entries
    const [project] = await db.insert(projectsTable)
      .values(testProject)
      .returning()
      .execute();

    const [mergeRequest] = await db.insert(mergeRequestsTable)
      .values({
        ...testMergeRequest,
        project_id: project.id
      })
      .returning()
      .execute();

    const [session] = await db.insert(codeReviewSessionsTable)
      .values({
        ...testSession,
        merge_request_id: mergeRequest.id
      })
      .returning()
      .execute();

    const result = await getDocumentationEntries(session.id);
    expect(result).toEqual([]);
  });

  it('should return documentation entries for session', async () => {
    // Create prerequisite data
    const [project] = await db.insert(projectsTable)
      .values(testProject)
      .returning()
      .execute();

    const [mergeRequest] = await db.insert(mergeRequestsTable)
      .values({
        ...testMergeRequest,
        project_id: project.id
      })
      .returning()
      .execute();

    const [session] = await db.insert(codeReviewSessionsTable)
      .values({
        ...testSession,
        merge_request_id: mergeRequest.id
      })
      .returning()
      .execute();

    // Create documentation entries
    await db.insert(documentationEntriesTable)
      .values(testDocumentationEntries.map(entry => ({
        ...entry,
        review_session_id: session.id
      })))
      .execute();

    const result = await getDocumentationEntries(session.id);

    // Should return all 5 entries
    expect(result).toHaveLength(5);

    // Verify basic structure
    result.forEach(entry => {
      expect(entry.id).toBeDefined();
      expect(entry.review_session_id).toEqual(session.id);
      expect(entry.content).toBeDefined();
      expect(entry.doc_type).toBeDefined();
      expect(entry.created_at).toBeInstanceOf(Date);
      expect(entry.updated_at).toBeInstanceOf(Date);
    });

    // Verify content matches
    const contents = result.map(entry => entry.content);
    expect(contents).toContain('This is a README update explaining the new feature.');
    expect(contents).toContain('API endpoint documentation for the new service.');
    expect(contents).toContain('Code comments explaining complex algorithm.');
    expect(contents).toContain('Architecture overview of the new microservice.');
    expect(contents).toContain('Additional API documentation for webhooks.');
  });

  it('should order results by doc_type (enum order) then created_at', async () => {
    // Create prerequisite data
    const [project] = await db.insert(projectsTable)
      .values(testProject)
      .returning()
      .execute();

    const [mergeRequest] = await db.insert(mergeRequestsTable)
      .values({
        ...testMergeRequest,
        project_id: project.id
      })
      .returning()
      .execute();

    const [session] = await db.insert(codeReviewSessionsTable)
      .values({
        ...testSession,
        merge_request_id: mergeRequest.id
      })
      .returning()
      .execute();

    // Insert entries with specific timing to test ordering
    const baseTime = new Date();
    
    // Insert in reverse order of expected result to test ordering
    await db.insert(documentationEntriesTable)
      .values([
        {
          content: 'Second readme entry',
          doc_type: 'readme' as const,
          file_path: 'README2.md',
          review_session_id: session.id,
          created_at: new Date(baseTime.getTime() + 2000) // 2 seconds later
        },
        {
          content: 'First architecture entry',
          doc_type: 'architecture' as const,
          file_path: null,
          review_session_id: session.id,
          created_at: new Date(baseTime.getTime() + 1000) // 1 second later
        },
        {
          content: 'First readme entry',
          doc_type: 'readme' as const,
          file_path: 'README.md',
          review_session_id: session.id,
          created_at: baseTime // earliest
        }
      ])
      .execute();

    const result = await getDocumentationEntries(session.id);

    expect(result).toHaveLength(3);

    // Should be ordered by doc_type (enum definition order), then by created_at
    // Enum order: ['readme', 'api_docs', 'code_comments', 'architecture']
    expect(result[0].doc_type).toEqual('readme');
    expect(result[0].content).toEqual('First readme entry');
    
    expect(result[1].doc_type).toEqual('readme');
    expect(result[1].content).toEqual('Second readme entry');
    
    expect(result[2].doc_type).toEqual('architecture');
    expect(result[2].content).toEqual('First architecture entry');
  });

  it('should only return entries for specified session', async () => {
    // Create prerequisite data for two sessions
    const [project] = await db.insert(projectsTable)
      .values(testProject)
      .returning()
      .execute();

    const [mergeRequest1] = await db.insert(mergeRequestsTable)
      .values({
        ...testMergeRequest,
        project_id: project.id,
        gitlab_mr_id: 2001
      })
      .returning()
      .execute();

    const [mergeRequest2] = await db.insert(mergeRequestsTable)
      .values({
        ...testMergeRequest,
        project_id: project.id,
        gitlab_mr_id: 2002,
        gitlab_mr_iid: 2
      })
      .returning()
      .execute();

    const [session1] = await db.insert(codeReviewSessionsTable)
      .values({
        ...testSession,
        merge_request_id: mergeRequest1.id
      })
      .returning()
      .execute();

    const [session2] = await db.insert(codeReviewSessionsTable)
      .values({
        ...testSession,
        merge_request_id: mergeRequest2.id
      })
      .returning()
      .execute();

    // Create documentation entries for both sessions
    await db.insert(documentationEntriesTable)
      .values([
        {
          content: 'Documentation for session 1',
          doc_type: 'readme' as const,
          file_path: 'README.md',
          review_session_id: session1.id
        },
        {
          content: 'Documentation for session 2',
          doc_type: 'readme' as const,
          file_path: 'README.md',
          review_session_id: session2.id
        }
      ])
      .execute();

    // Get entries for session 1 only
    const result = await getDocumentationEntries(session1.id);

    expect(result).toHaveLength(1);
    expect(result[0].review_session_id).toEqual(session1.id);
    expect(result[0].content).toEqual('Documentation for session 1');
  });

  it('should handle all doc_type enum values', async () => {
    // Create prerequisite data
    const [project] = await db.insert(projectsTable)
      .values(testProject)
      .returning()
      .execute();

    const [mergeRequest] = await db.insert(mergeRequestsTable)
      .values({
        ...testMergeRequest,
        project_id: project.id
      })
      .returning()
      .execute();

    const [session] = await db.insert(codeReviewSessionsTable)
      .values({
        ...testSession,
        merge_request_id: mergeRequest.id
      })
      .returning()
      .execute();

    // Create entries with all doc_type values
    const allDocTypes = ['readme', 'api_docs', 'code_comments', 'architecture'] as const;
    await db.insert(documentationEntriesTable)
      .values(allDocTypes.map(docType => ({
        content: `Content for ${docType}`,
        doc_type: docType,
        file_path: docType === 'architecture' ? null : `${docType}.md`,
        review_session_id: session.id
      })))
      .execute();

    const result = await getDocumentationEntries(session.id);

    expect(result).toHaveLength(4);
    
    // Verify all doc types are present
    const docTypes = result.map(entry => entry.doc_type);
    expect(docTypes).toContain('readme');
    expect(docTypes).toContain('api_docs');
    expect(docTypes).toContain('code_comments');
    expect(docTypes).toContain('architecture');

    // Verify enum definition ordering of doc_type
    // Enum order: ['readme', 'api_docs', 'code_comments', 'architecture']
    expect(result[0].doc_type).toEqual('readme');
    expect(result[1].doc_type).toEqual('api_docs');
    expect(result[2].doc_type).toEqual('code_comments');
    expect(result[3].doc_type).toEqual('architecture');
  });
});