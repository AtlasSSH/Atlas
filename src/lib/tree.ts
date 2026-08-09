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
    node.children.sort((a, b) =>
        a.folder!.name.localeCompare(b.folder!.name),
    );
    node.profiles.sort((a, b) => a.name.localeCompare(b.name));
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

export function flattenFolders(
    folders: Folder[],
): FlatFolderOption[] {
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
        const siblings = (folderMap.get(key) ?? []).slice().sort((a, b) =>
            a.name.localeCompare(b.name)
        );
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
