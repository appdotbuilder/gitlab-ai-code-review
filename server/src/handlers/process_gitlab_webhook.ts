import { db } from '../db';
import { projectsTable, mergeRequestsTable, codeReviewSessionsTable } from '../db/schema';
import { type ProcessWebhookInput, type CodeReviewSession } from '../schema';
import { eq } from 'drizzle-orm';

export async function processGitlabWebhook(input: ProcessWebhookInput): Promise<CodeReviewSession | null> {
  try {
    const { webhook } = input;
    
    // Only process merge request events
    if (webhook.object_kind !== 'merge_request') {
      return null;
    }
    
    // Step 1: Create or find project record
    let project = await db.select()
      .from(projectsTable)
      .where(eq(projectsTable.gitlab_project_id, webhook.project.id))
      .execute()
      .then(results => results[0]);
    
    if (!project) {
      const projectResults = await db.insert(projectsTable)
        .values({
          gitlab_project_id: webhook.project.id,
          name: webhook.project.name,
          web_url: webhook.project.web_url,
        })
        .returning()
        .execute();
      
      project = projectResults[0];
    }
    
    // Step 2: Create or find merge request record
    let mergeRequest = await db.select()
      .from(mergeRequestsTable)
      .where(eq(mergeRequestsTable.gitlab_mr_id, webhook.merge_request.id))
      .execute()
      .then(results => results[0]);
    
    if (!mergeRequest) {
      const mergeRequestResults = await db.insert(mergeRequestsTable)
        .values({
          project_id: project.id,
          gitlab_mr_id: webhook.merge_request.id,
          gitlab_mr_iid: webhook.merge_request.iid,
          title: webhook.merge_request.title,
          description: webhook.merge_request.description,
          source_branch: webhook.merge_request.source_branch,
          target_branch: webhook.merge_request.target_branch,
          author_name: webhook.merge_request.author.name,
          author_username: webhook.merge_request.author.username,
          web_url: webhook.merge_request.web_url,
        })
        .returning()
        .execute();
      
      mergeRequest = mergeRequestResults[0];
    }
    
    // Step 3: Create new code review session
    const reviewSessionResults = await db.insert(codeReviewSessionsTable)
      .values({
        merge_request_id: mergeRequest.id,
        status: 'pending',
      })
      .returning()
      .execute();
    
    const reviewSession = reviewSessionResults[0];
    
    // Return the created review session
    return {
      id: reviewSession.id,
      merge_request_id: reviewSession.merge_request_id,
      status: reviewSession.status,
      started_at: reviewSession.started_at,
      completed_at: reviewSession.completed_at,
      error_message: reviewSession.error_message,
      created_at: reviewSession.created_at,
      updated_at: reviewSession.updated_at,
    };
    
  } catch (error) {
    console.error('GitLab webhook processing failed:', error);
    throw error;
  }
}