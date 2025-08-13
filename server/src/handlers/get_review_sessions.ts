import { db } from '../db';
import { codeReviewSessionsTable, mergeRequestsTable } from '../db/schema';
import { type CodeReviewSession } from '../schema';
import { eq } from 'drizzle-orm';

export async function getReviewSessions(projectId?: number): Promise<CodeReviewSession[]> {
  try {
    let results;

    if (projectId !== undefined) {
      // Query with project filter using join
      results = await db.select({
        id: codeReviewSessionsTable.id,
        merge_request_id: codeReviewSessionsTable.merge_request_id,
        status: codeReviewSessionsTable.status,
        started_at: codeReviewSessionsTable.started_at,
        completed_at: codeReviewSessionsTable.completed_at,
        error_message: codeReviewSessionsTable.error_message,
        created_at: codeReviewSessionsTable.created_at,
        updated_at: codeReviewSessionsTable.updated_at,
      })
      .from(codeReviewSessionsTable)
      .innerJoin(mergeRequestsTable, eq(codeReviewSessionsTable.merge_request_id, mergeRequestsTable.id))
      .where(eq(mergeRequestsTable.project_id, projectId))
      .execute();
    } else {
      // Query all review sessions without filter
      results = await db.select({
        id: codeReviewSessionsTable.id,
        merge_request_id: codeReviewSessionsTable.merge_request_id,
        status: codeReviewSessionsTable.status,
        started_at: codeReviewSessionsTable.started_at,
        completed_at: codeReviewSessionsTable.completed_at,
        error_message: codeReviewSessionsTable.error_message,
        created_at: codeReviewSessionsTable.created_at,
        updated_at: codeReviewSessionsTable.updated_at,
      })
      .from(codeReviewSessionsTable)
      .execute();
    }

    return results.map(session => ({
      id: session.id,
      merge_request_id: session.merge_request_id,
      status: session.status,
      started_at: session.started_at,
      completed_at: session.completed_at,
      error_message: session.error_message,
      created_at: session.created_at,
      updated_at: session.updated_at,
    }));
  } catch (error) {
    console.error('Failed to fetch review sessions:', error);
    throw error;
  }
}