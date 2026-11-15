"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { LeadRow } from "@/lib/leads/types";

const ENROLLMENT_ERROR =
  "This lead belongs to an enrollment and cannot be deleted.";
const GENERIC_ERROR = "The lead could not be deleted. Try again.";

interface LeadRowActionsProps {
  lead: LeadRow;
  onEdit: () => void;
}

async function deleteErrorMessage(response: Response): Promise<string> {
  if (response.status === 409) return ENROLLMENT_ERROR;
  return friendlyApiErrorResponse(response, GENERIC_ERROR);
}

export function LeadRowActions({ lead, onEdit }: LeadRowActionsProps) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/leads/${lead.id}`, {
        method: "DELETE",
      });

      // A 404 means the lead is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setError(await deleteErrorMessage(response));
        return;
      }

      setConfirmOpen(false);
      router.refresh();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Actions for ${lead.full_name}`}
            className="text-gray-500 hover:text-black"
          >
            <MoreHorizontalIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <PencilIcon aria-hidden="true" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              setError(null);
              setConfirmOpen(true);
            }}
          >
            <Trash2Icon aria-hidden="true" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open) {
            setConfirmOpen(false);
            setError(null);
          }
        }}
        title={`Delete "${lead.full_name}"?`}
        description={error ?? "This removes the lead from every list. This cannot be undone."}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        pending={pending}
        destructive
      />
    </>
  );
}
