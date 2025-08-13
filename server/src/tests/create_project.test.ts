import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable } from '../db/schema';
import { type CreateProjectInput } from '../schema';
import { createProject } from '../handlers/create_project';
import { eq } from 'drizzle-orm';

// Test input data
const testInput: CreateProjectInput = {
  gitlab_project_id: 12345,
  name: 'Test Project',
  web_url: 'https://gitlab.com/test/project'
};

const secondTestInput: CreateProjectInput = {
  gitlab_project_id: 67890,
  name: 'Another Test Project',
  web_url: 'https://gitlab.com/test/another-project'
};

describe('createProject', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should create a new project', async () => {
    const result = await createProject(testInput);

    // Validate returned project structure
    expect(result.id).toBeDefined();
    expect(result.gitlab_project_id).toEqual(12345);
    expect(result.name).toEqual('Test Project');
    expect(result.web_url).toEqual('https://gitlab.com/test/project');
    expect(result.created_at).toBeInstanceOf(Date);
    expect(result.updated_at).toBeInstanceOf(Date);
    expect(typeof result.id).toBe('number');
    expect(result.id).toBeGreaterThan(0);
  });

  it('should save project to database correctly', async () => {
    const result = await createProject(testInput);

    // Verify project exists in database
    const projects = await db.select()
      .from(projectsTable)
      .where(eq(projectsTable.id, result.id))
      .execute();

    expect(projects).toHaveLength(1);
    const savedProject = projects[0];
    expect(savedProject.gitlab_project_id).toEqual(12345);
    expect(savedProject.name).toEqual('Test Project');
    expect(savedProject.web_url).toEqual('https://gitlab.com/test/project');
    expect(savedProject.created_at).toBeInstanceOf(Date);
    expect(savedProject.updated_at).toBeInstanceOf(Date);
  });

  it('should prevent duplicate gitlab_project_id', async () => {
    // Create first project
    await createProject(testInput);

    // Attempt to create second project with same gitlab_project_id
    const duplicateInput: CreateProjectInput = {
      gitlab_project_id: 12345, // Same as first project
      name: 'Duplicate Project',
      web_url: 'https://gitlab.com/test/duplicate'
    };

    await expect(createProject(duplicateInput)).rejects.toThrow(/already exists/i);
  });

  it('should allow different gitlab_project_ids', async () => {
    // Create first project
    const firstResult = await createProject(testInput);

    // Create second project with different gitlab_project_id
    const secondResult = await createProject(secondTestInput);

    // Both projects should exist with different IDs
    expect(firstResult.id).not.toEqual(secondResult.id);
    expect(firstResult.gitlab_project_id).toEqual(12345);
    expect(secondResult.gitlab_project_id).toEqual(67890);

    // Verify both projects exist in database
    const allProjects = await db.select()
      .from(projectsTable)
      .execute();

    expect(allProjects).toHaveLength(2);
  });

  it('should handle special characters in project name and URL', async () => {
    const specialInput: CreateProjectInput = {
      gitlab_project_id: 99999,
      name: 'Project with "quotes" & special chars',
      web_url: 'https://gitlab.com/namespace/project-with-dashes_and_underscores'
    };

    const result = await createProject(specialInput);

    expect(result.name).toEqual('Project with "quotes" & special chars');
    expect(result.web_url).toEqual('https://gitlab.com/namespace/project-with-dashes_and_underscores');

    // Verify in database
    const projects = await db.select()
      .from(projectsTable)
      .where(eq(projectsTable.id, result.id))
      .execute();

    expect(projects[0].name).toEqual('Project with "quotes" & special chars');
    expect(projects[0].web_url).toEqual('https://gitlab.com/namespace/project-with-dashes_and_underscores');
  });

  it('should set timestamps correctly', async () => {
    const beforeCreate = new Date();
    const result = await createProject(testInput);
    const afterCreate = new Date();

    // Timestamps should be within reasonable bounds
    expect(result.created_at.getTime()).toBeGreaterThanOrEqual(beforeCreate.getTime() - 1000);
    expect(result.created_at.getTime()).toBeLessThanOrEqual(afterCreate.getTime() + 1000);
    expect(result.updated_at.getTime()).toBeGreaterThanOrEqual(beforeCreate.getTime() - 1000);
    expect(result.updated_at.getTime()).toBeLessThanOrEqual(afterCreate.getTime() + 1000);

    // Created and updated timestamps should be close to each other for new records
    const timeDiff = Math.abs(result.updated_at.getTime() - result.created_at.getTime());
    expect(timeDiff).toBeLessThan(1000); // Less than 1 second difference
  });
});