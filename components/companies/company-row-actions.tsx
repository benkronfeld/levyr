"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  MoreHorizontalIcon,
  PencilIcon,
  TagsIcon,
  Trash2Icon,
} from "lucide-react";

import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CompanyRow } from "@/lib/companies/types";

interface CompanyRowActionsProps {
  company: CompanyRow;
  onEdit: (company: CompanyRow) => void;
  onManageTags: (company: CompanyRow) => void;
}

async function errorMessage(response: Response): Promise<string> {
  return friendlyApiErrorResponse(response);
}

export function CompanyRowActions({
  company,
  onEdit,
  onManageTags,
}: CompanyRowActionsProps) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/companies/${company.id}`, {
        method: "DELETE",
        headers: { Accept: "application/json" },
      });

      // A 404 means the company is already gone; treat it as success.
      if (!response.ok && response.status !== 404) {
        setError(await errorMessage(response));
        return;
      }

      setConfirmOpen(false);
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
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
            aria-label={`Actions for ${company.name}`}
            className="text-gray-500 hover:text-black"
          >
            <MoreHorizontalIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onEdit(company)}>
            <PencilIcon aria-hidden="true" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onManageTags(company)}>
            <TagsIcon aria-hidden="true" />
            Tags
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
        title={`Delete "${company.name}"?`}
        description={
          error ??
          "This removes the company and its list memberships and tags."
        }
        confirmLabel="Delete"
        onConfirm={() => {
          void handleDelete();
        }}
        pending={pending}
        destructive
      />
    </>
  );
}
