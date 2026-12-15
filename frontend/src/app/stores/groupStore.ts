import { create } from "zustand";
import { api } from "@/lib/axios";
import { useAuthStore } from "./useAuthStore";

// GET /group/all의 응답 형태 — 공개 API라 id/name만 내려온다.
interface Group {
  id: number;
  name: string;
}

interface GroupState {
  selectedGroup: number | null;
  groups: Group[];
  setSelectedGroup: (groupId: number | null) => void;
  setGroups: (groups: Group[]) => void;
  loadGroups: () => Promise<void>;
  deleteGroup: (groupId: number) => Promise<void>;
}

const STORAGE_KEY = "selectedGroupId";

// localStorage에서 마지막 선택한 그룹 ID 가져오기
const getStoredGroupId = (): number | null => {
  if (typeof window === "undefined") return null;
  const storedId = localStorage.getItem(STORAGE_KEY);
  return storedId ? Number(storedId) : null;
};

const reconcileSelectedGroup = (
  groups: Group[],
  selectedGroup: number | null,
) => {
  if (!selectedGroup || groups.some((group) => group.id === selectedGroup)) {
    return selectedGroup;
  }

  // 휴면 그룹은 공개 선택 목록에서 빠지지만, 로그인한 그룹장은 새 경기를
  // 만들어 다시 활성화할 수 있어야 하므로 자신의 그룹 선택은 유지한다.
  if (useAuthStore.getState().user?.groupId === selectedGroup) {
    return selectedGroup;
  }

  if (typeof window !== "undefined") {
    localStorage.removeItem(STORAGE_KEY);
  }
  return null;
};

export const useGroupStore = create<GroupState>((set) => ({
  selectedGroup: getStoredGroupId(),
  groups: [],
  setSelectedGroup: (groupId) => {
    if (typeof window !== "undefined") {
      if (groupId) {
        localStorage.setItem(STORAGE_KEY, String(groupId));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
    set({ selectedGroup: groupId });
  },
  setGroups: (groups) =>
    set((state) => ({
      groups,
      selectedGroup: reconcileSelectedGroup(groups, state.selectedGroup),
    })),
  loadGroups: async () => {
    try {
      const response = await api.get("/group/all");
      const groups = response.data;
      set((state) => ({
        groups,
        selectedGroup: reconcileSelectedGroup(groups, state.selectedGroup),
      }));
    } catch (error) {
      console.error("그룹 목록을 불러오는데 실패했습니다:", error);
    }
  },
  deleteGroup: async (groupId: number) => {
    try {
      const user = useAuthStore.getState().user;
      await api.delete(`/group/${groupId}`, {
        headers: {
          Authorization: `Bearer ${user?.accessToken}`,
        },
      });
      set((state) => {
        const isSelectedDeleted = state.selectedGroup === groupId;
        if (isSelectedDeleted && typeof window !== "undefined") {
          localStorage.removeItem(STORAGE_KEY);
        }
        return {
          groups: state.groups.filter((group) => group.id !== groupId),
          selectedGroup: isSelectedDeleted ? null : state.selectedGroup,
        };
      });
    } catch (error) {
      console.error("그룹 삭제에 실패했습니다:", error);
      throw error;
    }
  },
}));
