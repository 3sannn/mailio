"use client";

import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { Upload, File, CheckCircle2, X, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Papa from "papaparse";
import { Button } from "./ui/button";

interface FileUploadProps {
  onUpload: (files: File[], parsedData?: any[]) => void;
  acceptType?: "csv" | "image" | "pdf";
}

export function FileUpload({ onUpload, acceptType = "csv" }: FileUploadProps) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<any[] | null>(null);
  const [rowCount, setRowCount] = useState(0);

  const accept: Record<string, string[]> =
    acceptType === "csv"
      ? { "text/csv": [".csv"], "application/vnd.ms-excel": [".csv"] }
      : acceptType === "image"
      ? { "image/*": [".png", ".jpg", ".jpeg", ".webp"] }
      : { "application/pdf": [".pdf"] };

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      if (acceptedFiles.length === 0) return;
      const file = acceptedFiles[0];
      setUploadedFile(file);
      setIsProcessing(true);
      setParsedData(null);

      if (acceptType === "csv") {
        Papa.parse(file, {
          header: true,
          skipEmptyLines: true,
          complete: (results) => {
            setTimeout(() => {
              setIsProcessing(false);
              setParsedData(results.data as any[]);
              setRowCount((results.data as any[]).length);
            }, 600);
          },
          error: () => {
            setIsProcessing(false);
          },
        });
      } else {
        setTimeout(() => {
          setIsProcessing(false);
        }, 600);
      }
    },
    [acceptType]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept,
    maxFiles: 1,
  });

  const handleStartAnalysis = async () => {
    if (!uploadedFile) return;
    setIsSubmitting(true);
    await onUpload([uploadedFile], parsedData ?? undefined);
    setIsSubmitting(false);
  };

  const handleRemove = () => {
    setUploadedFile(null);
    setParsedData(null);
    setRowCount(0);
    setIsProcessing(false);
    setIsSubmitting(false);
  };

  return (
    <div className="w-full">
      <AnimatePresence mode="wait">
        {!uploadedFile ? (
          <motion.div
            key="dropzone"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.2 }}
          >
            <div
              {...getRootProps()}
              className={`border-2 border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                isDragActive
                  ? "border-foreground/30 bg-muted/60"
                  : "border-border hover:border-foreground/20 hover:bg-muted/30"
              }`}
            >
              <input {...getInputProps()} />
              <div className="h-10 w-10 rounded-lg border border-border bg-background flex items-center justify-center mb-3 shadow-sm">
                <Upload
                  className={`h-4 w-4 ${isDragActive ? "text-foreground" : "text-muted-foreground"}`}
                />
              </div>
              <p className="text-sm font-medium text-foreground mb-1">
                {isDragActive ? "Drop to upload" : "Drop file here, or click to browse"}
              </p>
              <p className="text-xs text-muted-foreground">
                {acceptType === "csv"
                  ? "CSV files only — one email or domain per row"
                  : acceptType === "image"
                  ? "PNG, JPG, or WebP images"
                  : "PDF documents only"}
              </p>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="uploaded"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="border border-border rounded-xl p-6 bg-white space-y-4"
          >
            {/* File info */}
            <div className="flex items-center gap-3">
              <div
                className={`h-9 w-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                  isProcessing
                    ? "bg-amber-50 border border-amber-200"
                    : "bg-emerald-50 border border-emerald-200"
                }`}
              >
                {isProcessing ? (
                  <Loader2 className="h-4 w-4 text-amber-600 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground truncate">{uploadedFile.name}</p>
                <p className="text-xs text-muted-foreground">
                  {isProcessing
                    ? "Parsing file…"
                    : acceptType === "csv" && rowCount > 0
                    ? `${rowCount} row${rowCount !== 1 ? "s" : ""} detected`
                    : "Ready to submit"}
                </p>
              </div>
              <button
                onClick={handleRemove}
                className="flex-shrink-0 p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                title="Remove file"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Actions */}
            {!isProcessing && (
              <div className="flex items-center gap-2 pt-1">
                <Button
                  size="sm"
                  className="gap-2 h-8 text-xs px-4"
                  onClick={handleStartAnalysis}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {isSubmitting ? "Queuing…" : "Start Analysis"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs text-muted-foreground"
                  onClick={handleRemove}
                >
                  Change File
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
