import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable, mergeRequestsTable } from '../db/schema';
import { type CreateMergeRequestInput, type CreateProjectInput } from '../schema';
import { createMergeRequest } from '../handlers/create_merge_request';
import { eq } from 'drizzle-orm';

// Test project data
const testProject: CreateProjectInput = {
  gitlab_project_id: 12345,
  name: 'Test Project',
  web_url: 'https://gitlab.example.com/group/test-project'
};

// Test merge request input
const testMRInput: CreateMergeRequestInput = {
  project_id: 0, // Will be set after creating project
  gitlab_mr_id: 101,
  gitlab_mr_iid: 1,
  title: 'Add new feature',
  description: 'This MR adds a new feature to the project',
  source_branch: 'feature/new-feature',
  target_branch: 'main',
  author_name: 'John Doe',
  author_username: 'johndoe',
  web_url: 'https://gitlab.example.com/group/test-project/-/merge_requests/1'
};

describe('createMergeRequest', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let createdProjectId: number;

  beforeEach(async () => {
    // Create a test project for merge requests
    const projectResult = await db.insert(projectsTable)
      .values(testProject)
      .returning()
      .execute();
    createdProjectId = projectResult[0].id;
  });

  it('should create a merge request', async () => {
    const input = { ...testMRInput, project_id: createdProjectId };
    const result = await createMergeRequest(input);

    // Basic field validation
    expect(result.project_id).toEqual(createdProjectId);
    expect(result.gitlab_mr_id).toEqual(101);
    expect(result.gitlab_mr_iid).toEqual(1);
    expect(result.title).toEqual('Add new feature');
    expect(result.description).toEqual('This MR adds a new feature to the project');
    expect(result.source_branch).toEqual('feature/new-feature');
    expect(result.target_branch).toEqual('main');
    expect(result.author_name).toEqual('John Doe');
    expect(result.author_username).toEqual('johndoe');
    expect(result.web_url).toEqual('https://gitlab.example.com/group/test-project/-/merge_requests/1');
    expect(result.id).toBeDefined();
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
  });

  it('should save merge request to database', async () => {
    const input = { ...testMRInput, project_id: createdProjectId };
    const result = await createMergeRequest(input);

    // Query the database to verify the MR was saved
    const savedMRs = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.id, result.id))
      .execute();

    expect(savedMRs).toHaveLength(1);
    const savedMR = savedMRs[0];
    expect(savedMR.project_id).toEqual(createdProjectId);
    expect(savedMR.gitlab_mr_id).toEqual(101);
    expect(savedMR.gitlab_mr_iid).toEqual(1);
    expect(savedMR.title).toEqual('Add new feature');
    expect(savedMR.description).toEqual('This MR adds a new feature to the project');
    expect(savedMR.source_branch).toEqual('feature/new-feature');
    expect(savedMR.target_branch).toEqual('main');
    expect(savedMR.author_name).toEqual('John Doe');
    expect(savedMR.author_username).toEqual('johndoe');
    expect(savedMR.web_url).toEqual('https://gitlab.example.com/group/test-project/-/merge_requests/1');
    expect(savedMR.created_at).toBeInstanceOf(Date);
    expect(savedMR.updated_at).toBeInstanceOf(Date);
  });

  it('should handle nullable description field', async () => {
    const inputWithNullDescription = { 
      ...testMRInput, 
      project_id: createdProjectId,
      description: null 
    };
    const result = await createMergeRequest(inputWithNullDescription);

    expect(result.description).toBeNull();

    // Verify in database
    const savedMRs = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.id, result.id))
      .execute();

    expect(savedMRs[0].description).toBeNull();
  });

  it('should throw error when project does not exist', async () => {
    const input = { ...testMRInput, project_id: 99999 }; // Non-existent project ID

    await expect(createMergeRequest(input)).rejects.toThrow(/Project with id 99999 not found/i);
  });

  it('should throw error when merge request with same gitlab_mr_id already exists', async () => {
    const input = { ...testMRInput, project_id: createdProjectId };
    
    // Create first merge request
    await createMergeRequest(input);

    // Try to create another with same gitlab_mr_id
    const duplicateInput = { 
      ...testMRInput, 
      project_id: createdProjectId,
      gitlab_mr_iid: 2, // Different IID but same gitlab_mr_id
      title: 'Different title'
    };

    await expect(createMergeRequest(duplicateInput)).rejects.toThrow(
      /Merge request with gitlab_mr_id 101 already exists/i
    );
  });

  it('should allow different gitlab_mr_ids for same project', async () => {
    const input1 = { ...testMRInput, project_id: createdProjectId };
    const input2 = { 
      ...testMRInput, 
      project_id: createdProjectId,
      gitlab_mr_id: 102, // Different gitlab_mr_id
      gitlab_mr_iid: 2,
      title: 'Second merge request'
    };

    const result1 = await createMergeRequest(input1);
    const result2 = await createMergeRequest(input2);

    expect(result1.gitlab_mr_id).toEqual(101);
    expect(result2.gitlab_mr_id).toEqual(102);
    expect(result1.id).not.toEqual(result2.id);

    // Verify both are in database
    const allMRs = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.project_id, createdProjectId))
      .execute();

    expect(allMRs).toHaveLength(2);
  });

  it('should handle foreign key constraint properly', async () => {
    // This test ensures the foreign key relationship is properly enforced
    const input = { ...testMRInput, project_id: createdProjectId };
    const result = await createMergeRequest(input);

    // Verify the merge request references the correct project
    const mrWithProject = await db.select()
      .from(mergeRequestsTable)
      .innerJoin(projectsTable, eq(mergeRequestsTable.project_id, projectsTable.id))
      .where(eq(mergeRequestsTable.id, result.id))
      .execute();

    expect(mrWithProject).toHaveLength(1);
    expect(mrWithProject[0].merge_requests.project_id).toEqual(createdProjectId);
    expect(mrWithProject[0].projects.name).toEqual('Test Project');
  });
});