/*
 * Ported from LlmTranslate (Vencord) for Sunbird / Discord Phoenix.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface MessageLike {
    id?: string;
    channel_id?: string;
    guild_id?: string;
    content?: string;
    edited_timestamp?: string | null;
    editedTimestamp?: string | null;
    author?: { id?: string; bot?: boolean; };
    referenced_message?: MessageLike | null;
    message_snapshots?: Array<{ message?: MessageLike; }>;
    embeds?: Array<{ type?: string; rawDescription?: string; }>;
    [key: string]: unknown;
}

export function getMessageContent(message: MessageLike | null | undefined): string {
    if (!message) return "";
    const snapshot = message.message_snapshots?.[0]?.message?.content;
    const moderation = message.embeds?.find(embed => embed.type === "auto_moderation_message")?.rawDescription;
    return (message.content || snapshot || moderation || "").trim();
}
