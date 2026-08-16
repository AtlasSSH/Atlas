import type { Folder, ServerProfile } from '@/types/domain';

export interface TreeNode {
    folder: Folder | null;
    profiles: ServerProfile[];
    children: TreeNode[];
}

export function buildTree(
    folders: Folder[],
    profiles: ServerProfile[],
): TreeNode {
    const folderMap = new Map<string, TreeNode>();

    for (const folder of folders) {
        folderMap.set(folder.id, {
            folder,
            profiles: [],
            children: [],
        });
    }

    for (const folder of folders) {
        const node = folderMap.get(folder.id)!;
        const parentId = folder.parentId;
        if (parentId && folderMap.has(parentId)) {
            folderMap.get(parentId)!.children.push(node);
        }
    }

    for (const profile of profiles) {
        if (profile.folderId && folderMap.has(profile.folderId)) {
            folderMap.get(profile.folderId)!.profiles.push(profile);
        }
    }

    const root: TreeNode = {
        folder: null,
        profiles: profiles.filter((p) => !p.folderId),
        children: [],
    };

    for (const node of folderMap.values()) {
        if (!node.folder!.parentId || !folderMap.has(node.folder!.parentId)) {
            root.children.push(node);
        }
    }

    sortNode(root);

    return root;
}

function sortNode(node: TreeNode) {
    node.children.sort((a, b) => a.folder!.sortOrder - b.folder!.sortOrder);
    node.profiles.sort((a, b) => a.sortOrder - b.sortOrder);
    for (const child of node.children) {
        sortNode(child);
    }
}

export function countDescendants(node: TreeNode): number {
    let count = node.profiles.length;
    for (const child of node.children) {
        count += countDescendants(child);
    }
    return count;
}

export interface FlatFolderOption {
    id: string;
    label: string;
    depth: number;
}

export function flattenFolders(folders: Folder[]): FlatFolderOption[] {
    const folderMap = new Map<string, Folder[]>();
    for (const folder of folders) {
        const parentId = folder.parentId ?? '__root__';
        const siblings = folderMap.get(parentId) ?? [];
        siblings.push(folder);
        folderMap.set(parentId, siblings);
    }

    const result: FlatFolderOption[] = [];

    function walk(parentId: string | null, depth: number) {
        const key = parentId ?? '__root__';
        const siblings = (folderMap.get(key) ?? [])
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder);
        for (const folder of siblings) {
            result.push({
                id: folder.id,
                label: folder.name,
                depth,
            });
            walk(folder.id, depth + 1);
        }
    }

    walk(null, 0);
    return result;
}

export interface VisibleItem {
    type: 'folder' | 'profile';
    id: string;
    folder: Folder | null;
    profile: ServerProfile | null;
    depth: number;
}

export type DropPosition = 'before' | 'after' | 'inside';

export interface DropIndicator {
    targetId: string;
    position: DropPosition;
}

export type TreeItemEntry =
    | { kind: 'folder'; folder: Folder; node: TreeNode }
    | { kind: 'profile'; profile: ServerProfile };

export function getItems(node: TreeNode): TreeItemEntry[] {
    const entries: TreeItemEntry[] = [
        ...node.children.map((c) => ({
            kind: 'folder' as const,
            folder: c.folder!,
            node: c,
        })),
        ...node.profiles.map((p) => ({
            kind: 'profile' as const,
            profile: p,
        })),
    ];
    entries.sort((a, b) => {
        const aOrder =
            a.kind === 'folder' ? a.folder.sortOrder : a.profile.sortOrder;
        const bOrder =
            b.kind === 'folder' ? b.folder.sortOrder : b.profile.sortOrder;
        return aOrder - bOrder;
    });
    return entries;
}

export function flattenVisibleTree(
    root: TreeNode,
    isExpanded: (id: string) => boolean,
): VisibleItem[] {
    const result: VisibleItem[] = [];

    function walk(node: TreeNode, depth: number) {
        for (const entry of getItems(node)) {
            if (entry.kind === 'folder') {
                const folder = entry.folder;
                result.push({
                    type: 'folder',
                    id: folder.id,
                    folder,
                    profile: null,
                    depth,
                });
                if (isExpanded(folder.id)) {
                    walk(entry.node, depth + 1);
                }
            } else {
                const profile = entry.profile;
                result.push({
                    type: 'profile',
                    id: profile.id,
                    folder: null,
                    profile,
                    depth,
                });
            }
        }
    }

    walk(root, 0);
    return result;
}

interface SortableItem {
    id: string;
    sortOrder: number;
    kind: 'folder' | 'profile';
}

function getContainerItems(
    profiles: ServerProfile[],
    folders: Folder[],
    containerId: string | null,
): SortableItem[] {
    const items: SortableItem[] = [];
    for (const f of folders) {
        const matches =
            containerId === null ? !f.parentId : f.parentId === containerId;
        if (matches) {
            items.push({ id: f.id, sortOrder: f.sortOrder, kind: 'folder' });
        }
    }
    for (const p of profiles) {
        const matches =
            containerId === null ? !p.folderId : p.folderId === containerId;
        if (matches) {
            items.push({ id: p.id, sortOrder: p.sortOrder, kind: 'profile' });
        }
    }
    items.sort((a, b) => a.sortOrder - b.sortOrder);
    return items;
}

export interface ReassignProfileArgs {
    profiles: ServerProfile[];
    folders: Folder[];
    movedProfileId: string;
    newFolderId: string | null;
    newSortOrder: number;
}

export function reassignProfileSortOrders(args: ReassignProfileArgs): {
    profiles: ServerProfile[];
    folders: Folder[];
} {
    const { profiles, folders, movedProfileId, newFolderId, newSortOrder } =
        args;

    const movedProfile = profiles.find((p) => p.id === movedProfileId);
    if (!movedProfile) return { profiles, folders };

    const oldContainerId = movedProfile.folderId;

    const newProfiles = profiles.map((p) => ({ ...p }));
    const newFolders = folders.map((f) => ({ ...f }));

    if (oldContainerId !== newFolderId) {
        const oldItems = getContainerItems(
            newProfiles,
            newFolders,
            oldContainerId,
        ).filter((item) => item.id !== movedProfileId);
        oldItems.forEach((item, idx) => {
            if (item.kind === 'folder') {
                const f = newFolders.find((x) => x.id === item.id);
                if (f) f.sortOrder = idx;
            } else {
                const p = newProfiles.find((x) => x.id === item.id);
                if (p) p.sortOrder = idx;
            }
        });

        const newItems = getContainerItems(
            newProfiles,
            newFolders,
            newFolderId,
        ).filter((item) => item.id !== movedProfileId);
        const insertIdx = newItems.findIndex(
            (item) => item.sortOrder >= newSortOrder,
        );
        const movedEntry: SortableItem = {
            id: movedProfileId,
            sortOrder: newSortOrder,
            kind: 'profile',
        };
        if (insertIdx === -1) {
            newItems.push(movedEntry);
        } else {
            newItems.splice(insertIdx, 0, movedEntry);
        }
        newItems.forEach((item, idx) => {
            if (item.kind === 'folder') {
                const f = newFolders.find((x) => x.id === item.id);
                if (f) f.sortOrder = idx;
            } else {
                const p = newProfiles.find((x) => x.id === item.id);
                if (p) {
                    p.sortOrder = idx;
                    p.folderId = newFolderId;
                }
            }
        });
    } else {
        const items = getContainerItems(
            newProfiles,
            newFolders,
            newFolderId,
        ).filter((item) => item.id !== movedProfileId);
        const insertIdx = items.findIndex(
            (item) => item.sortOrder >= newSortOrder,
        );
        const movedEntry: SortableItem = {
            id: movedProfileId,
            sortOrder: newSortOrder,
            kind: 'profile',
        };
        if (insertIdx === -1) {
            items.push(movedEntry);
        } else {
            items.splice(insertIdx, 0, movedEntry);
        }
        items.forEach((item, idx) => {
            if (item.kind === 'folder') {
                const f = newFolders.find((x) => x.id === item.id);
                if (f) f.sortOrder = idx;
            } else {
                const p = newProfiles.find((x) => x.id === item.id);
                if (p) p.sortOrder = idx;
            }
        });
    }

    return { profiles: newProfiles, folders: newFolders };
}

export interface ReassignFolderArgs {
    profiles: ServerProfile[];
    folders: Folder[];
    movedFolderId: string;
    newParentId: string | null;
    newSortOrder: number;
}

export function reassignFolderSortOrders(args: ReassignFolderArgs): {
    profiles: ServerProfile[];
    folders: Folder[];
} {
    const { profiles, folders, movedFolderId, newParentId, newSortOrder } =
        args;

    const movedFolder = folders.find((f) => f.id === movedFolderId);
    if (!movedFolder) return { profiles, folders };

    const oldContainerId = movedFolder.parentId;

    const newProfiles = profiles.map((p) => ({ ...p }));
    const newFolders = folders.map((f) => ({ ...f }));

    if (oldContainerId !== newParentId) {
        const oldItems = getContainerItems(
            newProfiles,
            newFolders,
            oldContainerId,
        ).filter((item) => item.id !== movedFolderId);
        oldItems.forEach((item, idx) => {
            if (item.kind === 'folder') {
                const f = newFolders.find((x) => x.id === item.id);
                if (f) f.sortOrder = idx;
            } else {
                const p = newProfiles.find((x) => x.id === item.id);
                if (p) p.sortOrder = idx;
            }
        });

        const newItems = getContainerItems(
            newProfiles,
            newFolders,
            newParentId,
        ).filter((item) => item.id !== movedFolderId);
        const insertIdx = newItems.findIndex(
            (item) => item.sortOrder >= newSortOrder,
        );
        const movedEntry: SortableItem = {
            id: movedFolderId,
            sortOrder: newSortOrder,
            kind: 'folder',
        };
        if (insertIdx === -1) {
            newItems.push(movedEntry);
        } else {
            newItems.splice(insertIdx, 0, movedEntry);
        }
        newItems.forEach((item, idx) => {
            if (item.kind === 'folder') {
                const f = newFolders.find((x) => x.id === item.id);
                if (f) {
                    f.sortOrder = idx;
                    f.parentId = newParentId;
                }
            } else {
                const p = newProfiles.find((x) => x.id === item.id);
                if (p) p.sortOrder = idx;
            }
        });
    } else {
        const items = getContainerItems(
            newProfiles,
            newFolders,
            newParentId,
        ).filter((item) => item.id !== movedFolderId);
        const insertIdx = items.findIndex(
            (item) => item.sortOrder >= newSortOrder,
        );
        const movedEntry: SortableItem = {
            id: movedFolderId,
            sortOrder: newSortOrder,
            kind: 'folder',
        };
        if (insertIdx === -1) {
            items.push(movedEntry);
        } else {
            items.splice(insertIdx, 0, movedEntry);
        }
        items.forEach((item, idx) => {
            if (item.kind === 'folder') {
                const f = newFolders.find((x) => x.id === item.id);
                if (f) f.sortOrder = idx;
            } else {
                const p = newProfiles.find((x) => x.id === item.id);
                if (p) p.sortOrder = idx;
            }
        });
    }

    return { profiles: newProfiles, folders: newFolders };
}

export function filterTree(root: TreeNode, query: string): TreeNode {
    const q = query.toLowerCase().trim();
    if (!q) return root;

    function walk(node: TreeNode): TreeNode {
        const filteredProfiles = node.profiles.filter(
            (p) =>
                p.name.toLowerCase().includes(q) ||
                p.hostname.toLowerCase().includes(q) ||
                p.username.toLowerCase().includes(q),
        );

        const filteredChildren = node.children
            .map(walk)
            .filter((c) => c.children.length > 0 || c.profiles.length > 0);

        return {
            folder: node.folder,
            profiles: filteredProfiles,
            children: filteredChildren,
        };
    }

    return walk(root);
}
