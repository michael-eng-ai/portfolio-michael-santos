import { promises as fs } from "node:fs";

import { buildLinkedinUgcShareContent } from "@/lib/linkedin";
import {
  isRetryableLinkedinPublishError,
  linkedinPostIdFromCreateResponse,
} from "@/lib/linkedin-retry";

const LINKEDIN_UGC_URL = "https://api.linkedin.com/v2/ugcPosts";
const LINKEDIN_IMAGES_URL = "https://api.linkedin.com/rest/images?action=initializeUpload";
const LINKEDIN_POSTS_URL = "https://api.linkedin.com/rest/posts";

export type LinkedInNewsAttachment = "image" | "article-link";

export type PublishLinkedInNewsInput = {
  accessToken: string;
  authorUrn: string;
  commentary: string;
  articleUrl: string;
  title: string;
  description: string;
  imagePath?: string | null;
  fetchImpl?: typeof fetch;
};

type InitializeUploadResponse = {
  value?: {
    uploadUrl?: string;
    image?: string;
  };
};

/** Active LinkedIn Marketing/REST version. 202612 is not released; 202611 runs until 2027-11-16. */
export const DEFAULT_LINKEDIN_VERSION = "202611";

export function linkedInApiVersion(): string {
  return process.env.LINKEDIN_VERSION?.trim() || DEFAULT_LINKEDIN_VERSION;
}

export function linkedInRestHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    "X-Restli-Protocol-Version": "2.0.0",
    "LinkedIn-Version": linkedInApiVersion(),
  };
}

export function buildLinkedinRestNewsPost(input: {
  authorUrn: string;
  commentary: string;
  articleUrl?: string | null;
  title?: string | null;
  description?: string | null;
  imageUrn: string;
}) {
  const articleUrl = input.articleUrl?.trim();
  const title = input.title?.trim();
  const description = input.description?.trim();
  const content = articleUrl
    ? {
        article: {
          source: articleUrl,
          thumbnail: input.imageUrn,
          ...(title ? { title: title.slice(0, 400) } : {}),
          ...(description ? { description: description.slice(0, 400) } : {}),
        },
      }
    : {
        media: {
          id: input.imageUrn,
          ...(title ? { title: title.slice(0, 400) } : {}),
        },
      };

  return {
    author: input.authorUrn,
    commentary: input.commentary,
    visibility: "PUBLIC" as const,
    distribution: {
      feedDistribution: "MAIN_FEED" as const,
      targetEntities: [] as string[],
      thirdPartyDistributionChannels: [] as string[],
    },
    content,
    lifecycleState: "PUBLISHED" as const,
    isReshareDisabledByAuthor: false,
  };
}

function safeDetail(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/Bearer\s+\S+/gi, "Bearer redacted").slice(0, 300);
}

/**
 * Upload a local raster through LinkedIn's Images API and return urn:li:image:....
 */
export async function uploadLinkedinImage(input: {
  accessToken: string;
  ownerUrn: string;
  filePath: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const fetchFn = input.fetchImpl ?? fetch;
  const bytes = await fs.readFile(input.filePath);
  const initResponse = await fetchFn(LINKEDIN_IMAGES_URL, {
    method: "POST",
    headers: linkedInRestHeaders(input.accessToken),
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: input.ownerUrn,
      },
    }),
  });

  if (!initResponse.ok) {
    const message = await initResponse.text();
    throw new Error(`LinkedIn image initializeUpload failed: ${initResponse.status} ${message.slice(0, 240)}`);
  }

  const registered = (await initResponse.json()) as InitializeUploadResponse;
  const uploadUrl = registered.value?.uploadUrl;
  const imageUrn = registered.value?.image;
  if (!uploadUrl || !imageUrn) {
    throw new Error("LinkedIn image initializeUpload response missing uploadUrl or image URN.");
  }

  const uploadResponse = await fetchFn(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      "Content-Type": "application/octet-stream",
    },
    body: bytes,
  });

  if (!uploadResponse.ok) {
    const message = await uploadResponse.text();
    throw new Error(`LinkedIn image binary upload failed: ${uploadResponse.status} ${message.slice(0, 240)}`);
  }

  return imageUrn;
}

async function postArticleLink(input: PublishLinkedInNewsInput, fetchFn: typeof fetch): Promise<string> {
  const response = await fetchFn(LINKEDIN_UGC_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.accessToken}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      author: input.authorUrn,
      lifecycleState: "PUBLISHED",
      specificContent: {
        "com.linkedin.ugc.ShareContent": buildLinkedinUgcShareContent({
          commentary: input.commentary,
          articleUrl: input.articleUrl,
          title: input.title,
          description: input.description,
        }),
      },
      visibility: {
        "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
      },
    }),
  });

  const status = response.status;
  if (status >= 200 && status < 300) {
    return linkedinPostIdFromCreateResponse(status, response.headers.get("x-restli-id"));
  }

  const errorDetail = await response.text();
  return linkedinPostIdFromCreateResponse(status, null, errorDetail);
}

/**
 * Prefer a Posts API article card whose thumbnail is the generated image.
 * If the Images API or the image post is rejected, publish the existing link preview.
 */
export async function publishNewsToLinkedIn(
  input: PublishLinkedInNewsInput,
): Promise<{ postId: string; attachment: LinkedInNewsAttachment }> {
  const fetchFn = input.fetchImpl ?? fetch;
  const imagePath = input.imagePath?.trim();

  if (imagePath) {
    try {
      const imageUrn = await uploadLinkedinImage({
        accessToken: input.accessToken,
        ownerUrn: input.authorUrn,
        filePath: imagePath,
        fetchImpl: fetchFn,
      });
      const response = await fetchFn(LINKEDIN_POSTS_URL, {
        method: "POST",
        headers: linkedInRestHeaders(input.accessToken),
        body: JSON.stringify(buildLinkedinRestNewsPost({
          authorUrn: input.authorUrn,
          commentary: input.commentary,
          articleUrl: input.articleUrl,
          title: input.title,
          description: input.description,
          imageUrn,
        })),
      });
      const status = response.status;
      if (status >= 200 && status < 300) {
        return {
          postId: linkedinPostIdFromCreateResponse(status, response.headers.get("x-restli-id")),
          attachment: "image",
        };
      }

      const errorDetail = await response.text();
      const error = new Error(`LinkedIn image post failed: ${status} ${errorDetail.slice(0, 240)}`);
      if (isRetryableLinkedinPublishError(error) || status === 429 || status >= 500) {
        throw Object.assign(error, { status });
      }
      console.warn(
        `[linkedin] image post was rejected; publishing the article link preview instead. ${safeDetail(error)}`,
      );
    } catch (error) {
      if (isRetryableLinkedinPublishError(error)) {
        throw error;
      }
      console.warn(
        `[linkedin] image attachment failed; publishing the article link preview instead. ${safeDetail(error)}`,
      );
    }
  }

  return {
    postId: await postArticleLink(input, fetchFn),
    attachment: "article-link",
  };
}
