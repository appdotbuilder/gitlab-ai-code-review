import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { projectsTable } from '../db/schema';
import { type CreateProjectInput } from '../schema';
import { getProjects } from '../handlers/get_projects';

// Test data
const testProject1: CreateProjectInput = {
  gitlab_project_id: 123,
  name: 'Test Project 1',
  web_url: 'https://gitlab.com/test/project1'
};

const testProject2: CreateProjectInput = {
  gitlab_project_id: 456,
  name: 'Test Project 2',
  web_url: 'https://gitlab.com/test/project2'
};

describe('getProjects', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  it('should return empty array when no projects exist', async () => {
    const result = await getProjects();

    expect(result).toEqual([]);
  });

  it('should return all projects from database', async () => {
    // Create test projects
    await db.insert(projectsTable)
      .values([testProject1, testProject2])
      .execute();

    const result = await getProjects();

    expect(result).toHaveLength(2);
    
    // Verify first project
    const project1 = result.find(p => p.gitlab_project_id === 123);
    expect(project1).toBeDefined();
    expect(project1!.name).toBe('Test Project 1');
    expect(project1!.web_url).toBe('https://gitlab.com/test/project1');
    expect(project1!.id).toBeDefined();
    expect(project1!.created_at).toBeInstanceOf(Date);
    expect(project1!.updated_at).toBeInstanceOf(Date);

    // Verify second project
    const project2 = result.find(p => p.gitlab_project_id === 456);
    expect(project2).toBeDefined();
    expect(project2!.name).toBe('Test Project 2');
    expect(project2!.web_url).toBe('https://gitlab.com/test/project2');
    expect(project2!.id).toBeDefined();
    expect(project2!.created_at).toBeInstanceOf(Date);
    expect(project2!.updated_at).toBeInstanceOf(Date);
  });

  it('should return projects in database insertion order', async () => {
    // Insert projects in specific order
    await db.insert(projectsTable)
      .values(testProject1)
      .execute();

    // Small delay to ensure different timestamps
    await new Promise(resolve => setTimeout(resolve, 1));

    await db.insert(projectsTable)
      .values(testProject2)
      .execute();

    const result = await getProjects();

    expect(result).toHaveLength(2);
    
    // Projects should be returned in order of their IDs (which corresponds to insertion order)
    expect(result[0].gitlab_project_id).toBe(123);
    expect(result[1].gitlab_project_id).toBe(456);
    expect(result[0].created_at.getTime()).toBeLessThanOrEqual(result[1].created_at.getTime());
  });

  it('should return projects with all required fields', async () => {
    await db.insert(projectsTable)
      .values(testProject1)
      .execute();

    const result = await getProjects();

    expect(result).toHaveLength(1);
    const project = result[0];

    // Verify all required fields are present
    expect(typeof project.id).toBe('number');
    expect(typeof project.gitlab_project_id).toBe('number');
    expect(typeof project.name).toBe('string');
    expect(typeof project.web_url).toBe('string');
    expect(project.created_at).toBeInstanceOf(Date);
    expect(project.updated_at).toBeInstanceOf(Date);

    // Verify specific values
    expect(project.gitlab_project_id).toBe(123);
    expect(project.name).toBe('Test Project 1');
    expect(project.web_url).toBe('https://gitlab.com/test/project1');
  });

  it('should handle large number of projects', async () => {
    // Create multiple projects
    const projects = Array.from({ length: 10 }, (_, i) => ({
      gitlab_project_id: 1000 + i,
      name: `Bulk Project ${i + 1}`,
      web_url: `https://gitlab.com/bulk/project${i + 1}`
    }));

    await db.insert(projectsTable)
      .values(projects)
      .execute();

    const result = await getProjects();

    expect(result).toHaveLength(10);
    
    // Verify all projects are returned
    const gitlabIds = result.map(p => p.gitlab_project_id).sort();
    const expectedIds = Array.from({ length: 10 }, (_, i) => 1000 + i);
    expect(gitlabIds).toEqual(expectedIds);

    // Verify each project has proper structure
    result.forEach(project => {
      expect(project.id).toBeDefined();
      expect(project.gitlab_project_id).toBeGreaterThanOrEqual(1000);
      expect(project.name).toMatch(/^Bulk Project \d+$/);
      expect(project.web_url).toMatch(/^https:\/\/gitlab\.com\/bulk\/project\d+$/);
      expect(project.created_at).toBeInstanceOf(Date);
      expect(project.updated_at).toBeInstanceOf(Date);
    });
  });
});