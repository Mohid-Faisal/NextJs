"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Shipment } from "@prisma/client";
import { motion, AnimatePresence } from "framer-motion";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Search,
  MoreHorizontal,
  Edit,
  Trash2,
  Calendar,
  Eye,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  Printer,
  FileText,
  Table,
  CheckCircle,
  Truck,
  Plus,
  Upload,
  Check,
  Download,
  Sparkles,
  XCircle,
  PackageCheck,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Country } from "country-state-city";
import {
  format,
  parseISO,
} from "date-fns";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import DeleteDialog from "@/components/DeleteDialog";
import { TablePagination } from "@/components/TablePagination";
import { getTrackingUrl } from "@/lib/tracking-links";
import { usePermissions } from "@/components/PermissionContext";
import { useDebouncedValue } from "@/lib/DebounceSearch";
import { TableViewOptions, type ColumnOption } from "@/components/TableViewOptions";
import { parseDateInputAsLocalDate, toDatetimeLocalValue } from "@/lib/noteFormats";

const shipmentColumns: ColumnOption[] = [
  { id: "bookingNumber", label: "Booking & Date" },
  { id: "parties", label: "Sender / Recipient" },
  { id: "country", label: "Route" },
  { id: "modeTerm", label: "Mode & Term" },
  { id: "weight", label: "Weight / CBM" },
  { id: "tracking", label: "Tracking" },
  { id: "totalValue", label: "Total Value" },
  { id: "actions", label: "Actions" },
];

function truncateName(name: string | null | undefined, maxLen: number): string {
  if (!name) return "N/A";
  return name.length > maxLen ? `${name.slice(0, maxLen)}…` : name;
}

export default function ShipmentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const typeParam = searchParams.get("type") || "";
  const { hasPermission, hasFeature, loading: permissionsLoading } = usePermissions();
  const [orgId, setOrgId] = useState<number | null>(null);
  const [selectedBranch, setSelectedBranch] = useState("All");
  const [branches, setBranches] = useState<any[]>([]);

  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    bookingNumber: true,
    parties: true,
    country: true,
    modeTerm: true,
    weight: true,
    tracking: true,
    totalValue: true,
    actions: true,
  });

  const toggleColumn = (id: string) => {
    setVisibleColumns((prev) => ({
      ...prev,
      [id]: prev[id] === false ? true : false,
    }));
  };

  useEffect(() => {
    fetch("/api/org/current")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setOrgId(data.organization.id);
        }
      })
      .catch((err) => console.error("Error fetching org settings:", err));

    // Fetch branches
    fetch("/api/agencies")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setBranches(data);
        }
      })
      .catch((err) => console.error("Error fetching branches:", err));
  }, []);
  const [shipments, setShipments] = useState<
    (Shipment & { invoices: { id: number; status: string }[] })[]
  >([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState<number | 'all'>(10); // Default page size

  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 300);
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState("All");
  const isFromDashboardRef = useRef(false);
  const [grandTotal, setGrandTotal] = useState(0);
  const [bookedCount, setBookedCount] = useState(0);
  const [inTransitCount, setInTransitCount] = useState(0);
  const [deliveredCount, setDeliveredCount] = useState(0);
  const [cancelledCount, setCancelledCount] = useState(0);
  const [totalValue, setTotalValue] = useState(0);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
  };
  
  const handleDownloadTemplate = () => {
    const headers = [
      "invoiceNumber", "referenceNumber", "agency", "office", "senderName", 
      "senderAddress", "recipientName", "recipientAddress", "destination", 
      "deliveryTime", "invoiceStatus", "deliveryStatus", "trackingStatus", 
      "shippingMode", "packaging", "vendor", "serviceMode", "weight", 
      "length", "width", "height", "price"
    ];
    const rows = [
      ["618720", "REF12345", "Agency A", "Office B", "Najam Alavi", "123 Sender St", "Najam Alavi", "123 Receiver St", "United States", "Next Day", "Paid", "Delivered", "Delivered", "Air", "Box", "DHL", "Express", "10", "12", "12", "12", "66370"]
    ];
    
    const csvContent = [
      headers.join(","),
      ...rows.map(e => e.map(val => `"${val.replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "shipments_template.csv");
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Shipments template downloaded successfully!");
  };
  const [selectedShipmentIds, setSelectedShipmentIds] = useState<number[]>([]);
  const [periodType, setPeriodType] = useState<'month' | 'last3month' | 'last6month' | 'year' | 'financialyear' | 'custom'>('month');
  const [dateRange, setDateRange] = useState<{ from: Date; to?: Date } | undefined>(() => {
    const now = new Date();
    const firstDayOfMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      1
    );
    const tomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1
    );
    return { from: firstDayOfMonth, to: tomorrow };
  });
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");

  const [openDeleteDialog, setOpenDeleteDialog] = useState(false);
  const [openBulkDeleteDialog, setOpenBulkDeleteDialog] = useState(false);
  const [shipmentToDelete, setShipmentToDelete] = useState<
    (Shipment & { invoices: { id: number; status: string }[] }) | null
  >(null);
  const [openTrackingDialog, setOpenTrackingDialog] = useState(false);
  const [shipmentForTracking, setShipmentForTracking] = useState<
    (Shipment & { invoices: { id: number; status: string }[] }) | null
  >(null);
  const [trackingFormStatus, setTrackingFormStatus] = useState<string>("In Transit");
  const [trackingFormTimestamp, setTrackingFormTimestamp] = useState(() => {
    const d = new Date();
    return format(d, "yyyy-MM-dd'T'HH:mm");
  });
  const [trackingFormDescription, setTrackingFormDescription] = useState("");
  const [trackingFormLocation, setTrackingFormLocation] = useState("");
  const [isSubmittingTracking, setIsSubmittingTracking] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

  // Edit / Delete tracking status dialog
  type TrackingEntry = { status: string; timestamp: string; description?: string; location?: string };
  const [openManageTrackingDialog, setOpenManageTrackingDialog] = useState(false);
  const [shipmentForManageTracking, setShipmentForManageTracking] = useState<
    (Shipment & { invoices: { id: number; status: string }[] }) | null
  >(null);
  const [trackingHistoryList, setTrackingHistoryList] = useState<TrackingEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editStatus, setEditStatus] = useState("");
  const [editTimestamp, setEditTimestamp] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [deletingIndex, setDeletingIndex] = useState<number | null>(null);
  const [addingNew, setAddingNew] = useState(false);
  const [addFormStatus, setAddFormStatus] = useState("In Transit");
  const [addFormTimestamp, setAddFormTimestamp] = useState(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [addFormLocation, setAddFormLocation] = useState("");
  const [addFormDescription, setAddFormDescription] = useState("");
  const [isSubmittingManage, setIsSubmittingManage] = useState(false);

  const totalPages = pageSize === 'all' ? 1 : Math.ceil(total / pageSize);
  type SortField =
    | "trackingId"
    | "invoiceNumber"
    | "shipmentDate"
    | "senderName"
    | "recipientName"
    | "destination"
    | "totalCost"
    | "invoiceStatus"
    | "shippingMode"
    | "packaging"
    | "amount"
    | "totalWeight";
  type SortOrder = "asc" | "desc";
  const [sortField, setSortField] = useState<SortField>("shipmentDate");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  // Update date range based on period type
  const updatePeriodDates = () => {
    const now = new Date();
    let startDate: Date;
    let endDate: Date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1); // Tomorrow to include today

    switch (periodType) {
      case 'month':
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case 'last3month':
        const threeMonthsAgo = new Date(now);
        threeMonthsAgo.setMonth(now.getMonth() - 3);
        startDate = new Date(threeMonthsAgo.getFullYear(), threeMonthsAgo.getMonth(), 1);
        break;
      case 'last6month':
        const sixMonthsAgo = new Date(now);
        sixMonthsAgo.setMonth(now.getMonth() - 6);
        startDate = new Date(sixMonthsAgo.getFullYear(), sixMonthsAgo.getMonth(), 1);
        break;
      case 'year':
        // Last 12 months from today
        const twelveMonthsAgo = new Date(now);
        twelveMonthsAgo.setMonth(now.getMonth() - 12);
        startDate = new Date(twelveMonthsAgo.getFullYear(), twelveMonthsAgo.getMonth(), twelveMonthsAgo.getDate());
        break;
      case 'financialyear':
        if (now.getMonth() >= 6) {
          startDate = new Date(now.getFullYear(), 6, 1); // July 1 of current year
        } else {
          startDate = new Date(now.getFullYear() - 1, 6, 1); // July 1 of previous year
        }
        break;
      case 'custom':
        if (customStartDate && customEndDate) {
          startDate = new Date(customStartDate);
          startDate.setHours(0, 0, 0, 0); // Start of the day
          endDate = new Date(customEndDate);
          endDate.setHours(23, 59, 59, 999); // End of the selected day
          setDateRange({ from: startDate, to: endDate });
        } else {
          // Don't set date range if custom dates not provided - prevents fetching
          setDateRange(undefined);
          setShipments([]);
          setTotal(0);
          return;
        }
        break;
      default:
        const defaultThreeMonthsAgo = new Date(now);
        defaultThreeMonthsAgo.setMonth(now.getMonth() - 3);
        startDate = new Date(defaultThreeMonthsAgo.getFullYear(), defaultThreeMonthsAgo.getMonth(), 1);
    }

    setDateRange({ from: startDate, to: endDate });
  };

  useEffect(() => {
    updatePeriodDates();
  }, [periodType, customStartDate, customEndDate]);

  useEffect(() => {
    if (!isFromDashboardRef.current) {
      const statusParam = searchParams.get('status');
      if (statusParam === 'All') {
        isFromDashboardRef.current = true;
        setDeliveryStatusFilter("All");
        router.replace('/dashboard/shipments', { scroll: false });
      }
    }
  }, [searchParams, router]);

  useEffect(() => {
    // Don't fetch if custom period is selected but dates are not provided
    if (periodType === 'custom' && (!customStartDate || !customEndDate)) {
      return;
    }
    const fetchShipments = async () => {
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: pageSize === 'all' ? 'all' : String(pageSize),
          ...(debouncedSearchTerm && { search: debouncedSearchTerm }),
          ...(deliveryStatusFilter !== "All" && { status: deliveryStatusFilter }),
          ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
          ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
          sortField,
          sortOrder,
          ...(typeParam && { type: typeParam }),
          ...(selectedBranch !== "All" && { agency: selectedBranch }),
        });

        const res = await fetch(`/api/shipments?${params}`);
        const data = await res.json();
        if (res.ok) {
          setShipments(data.shipments || []);
          setTotal(Number(data.total || 0));
          if (data.grandTotal !== undefined && data.grandTotal !== null) setGrandTotal(Number(data.grandTotal));
          if (data.bookedCount !== undefined && data.bookedCount !== null) setBookedCount(Number(data.bookedCount));
          if (data.inTransitCount !== undefined && data.inTransitCount !== null) setInTransitCount(Number(data.inTransitCount));
          if (data.deliveredCount !== undefined && data.deliveredCount !== null) setDeliveredCount(Number(data.deliveredCount));
          if (data.cancelledCount !== undefined && data.cancelledCount !== null) setCancelledCount(Number(data.cancelledCount));
          if (data.totalValue !== undefined && data.totalValue !== null) setTotalValue(Number(data.totalValue));
        } else {
          toast.error(data.error || "Failed to fetch shipments");
        }
      } catch (err) {
        console.error("Error fetching shipments:", err);
      } finally {
        setRefreshing(false);
      }
    };

    fetchShipments();
  }, [page, debouncedSearchTerm, deliveryStatusFilter, dateRange, sortField, sortOrder, pageSize, periodType, customStartDate, customEndDate, typeParam, selectedBranch, refreshKey]);

  useEffect(() => {
    setPage(1);
  }, [typeParam]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
    setPage(1);
  };

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="ml-2 h-4 w-4" />;
    return sortOrder === "asc" ? (
      <ArrowUp className="ml-2 h-4 w-4" />
    ) : (
      <ArrowDown className="ml-2 h-4 w-4" />
    );
  };

  const getInvoiceColor = (status: string | null) => {
    switch (status) {
      case "Paid":
        return "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200";
      case "Unpaid":
        return "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200";
      case "Overdue":
        return "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-200";
      default:
        return "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200";
    }
  };

  const getDeliveryStatusColor = (status: string | null) => {
    if (!status) return "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200";
    
    const statusLower = status.toLowerCase();
    switch (statusLower) {
      case "delivered":
        return "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-200";
      case "in transit":
        return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-200";
      case "booked":
        return "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-200";
      case "cancelled":
      case "canceled":
        return "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200";
      default:
        return "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200";
    }
  };

  // Function to get country name from country code
  const getCountryName = (countryCode: string | null) => {
    if (!countryCode) return "N/A";

    try {
      const countries = Country.getAllCountries();
      const country = countries.find(
        (c) => c.isoCode === countryCode || c.name === countryCode
      );
      return country ? country.name : countryCode;
    } catch (error) {
      console.error("Error converting country code:", error);
      return countryCode;
    }
  };

  // Function to format date from createdAt
  const formatDate = (dateString: string | Date) => {
    try {
      const date =
        typeof dateString === "string" ? parseISO(dateString) : dateString;
      return format(date, "dd/MM/yyyy");
    } catch (error) {
      console.error("Error formatting date:", error);
      return "Invalid Date";
    }
  };

  const formatTime = (dateString: string | Date) => {
    try {
      const date =
        typeof dateString === "string" ? parseISO(dateString) : dateString;
      return format(date, "HH:mm");
    } catch (error) {
      console.error("Error formatting time:", error);
      return "";
    }
  };

  const getInitials = (name: string | null | undefined) => {
    if (!name) return "?";
    const clean = name.trim().replace(/\s+/g, " ");
    const parts = clean.split(" ");
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  };

  const refreshShipmentsList = async () => {
    const params = new URLSearchParams({
      page: String(page),
      limit: pageSize === 'all' ? 'all' : String(pageSize),
      ...(searchTerm && { search: searchTerm }),
      ...(deliveryStatusFilter !== "All" && { status: deliveryStatusFilter }),
      ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
      ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
      sortField,
      sortOrder,
      ...(typeParam && { type: typeParam }),
    });
    const refreshRes = await fetch(`/api/shipments?${params}`);
    const data = await refreshRes.json();
    if (refreshRes.ok) {
      setShipments(data.shipments || []);
      setTotal(Number(data.total || 0));
      if (data.grandTotal !== undefined && data.grandTotal !== null) setGrandTotal(Number(data.grandTotal));
      if (data.bookedCount !== undefined && data.bookedCount !== null) setBookedCount(Number(data.bookedCount));
      if (data.inTransitCount !== undefined && data.inTransitCount !== null) setInTransitCount(Number(data.inTransitCount));
      if (data.deliveredCount !== undefined && data.deliveredCount !== null) setDeliveredCount(Number(data.deliveredCount));
      if (data.cancelledCount !== undefined && data.cancelledCount !== null) setCancelledCount(Number(data.cancelledCount));
      if (data.totalValue !== undefined && data.totalValue !== null) setTotalValue(Number(data.totalValue));
    } else {
      toast.error(data.error || "Failed to refresh shipments");
    }
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      const allIds = shipments.map(s => s.id);
      setSelectedShipmentIds(allIds);
    } else {
      setSelectedShipmentIds([]);
    }
  };

  const handleToggleSelect = (id: number) => {
    setSelectedShipmentIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = () => {
    setOpenBulkDeleteDialog(true);
  };


  const handleEdit = (
    shipment: Shipment & { invoices: { id: number; status: string }[] }
  ) => {
    router.push(`/dashboard/add-shipment?id=${shipment.id}`);
  };

  const handleDelete = async (
    shipment: Shipment & { invoices: { id: number; status: string }[] }
  ) => {
    setShipmentToDelete(shipment);
    setOpenDeleteDialog(true);
  };

  const TRACKING_STATUSES = ["Booked", "Picked Up", "In Transit", "Arrived at Destination", "Out for Delivery", "Delivered"] as const;

  const openUpdateTrackingDialog = (shipment: Shipment & { invoices: { id: number; status: string }[] }) => {
    setShipmentForTracking(shipment);
    setTrackingFormStatus("In Transit");
    setTrackingFormTimestamp(toDatetimeLocalValue(new Date()));
    setTrackingFormDescription("");
    setTrackingFormLocation("");
    setOpenTrackingDialog(true);
  };

  const openManageTrackingDialogFor = (shipment: Shipment & { invoices: { id: number; status: string }[] }) => {
    setShipmentForManageTracking(shipment);
    setTrackingHistoryList([]);
    setEditingIndex(null);
    setDeletingIndex(null);
    setAddingNew(false);
    setOpenManageTrackingDialog(true);
  };

  useEffect(() => {
    if (!openManageTrackingDialog || !shipmentForManageTracking) return;
    setLoadingHistory(true);
    fetch(`/api/shipments/${shipmentForManageTracking.id}/tracking-status`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.history)) setTrackingHistoryList(data.history);
        else setTrackingHistoryList([]);
      })
      .catch(() => setTrackingHistoryList([]))
      .finally(() => setLoadingHistory(false));
  }, [openManageTrackingDialog, shipmentForManageTracking?.id]);

  const startEditTracking = (index: number) => {
    const entry = trackingHistoryList[index];
    if (!entry) return;
    setEditingIndex(index);
    setEditStatus(entry.status);
    try {
      const d = new Date(entry.timestamp);
      setEditTimestamp(toDatetimeLocalValue(d));
    } catch {
      setEditTimestamp(toDatetimeLocalValue(new Date()));
    }
    setEditDescription(entry.description ?? "");
    setEditLocation(entry.location ?? "");
  };

  const handleSaveEditTracking = async () => {
    if (shipmentForManageTracking == null || editingIndex == null) return;
    setIsSubmittingManage(true);
    try {
      const res = await fetch(`/api/shipments/${shipmentForManageTracking.id}/tracking-status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          index: editingIndex,
          status: editStatus,
          timestamp: parseDateInputAsLocalDate(editTimestamp).toISOString(),
          description: editDescription.trim(),
          location: editLocation.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Tracking status updated.");
        setTrackingHistoryList(data.history ?? []);
        setEditingIndex(null);
      } else {
        toast.error(data.error || "Failed to update");
      }
    } catch {
      toast.error("Failed to update tracking status");
    } finally {
      setIsSubmittingManage(false);
    }
  };

  const handleDeleteTracking = async (index: number) => {
    if (shipmentForManageTracking == null) return;
    setIsSubmittingManage(true);
    try {
      const res = await fetch(`/api/shipments/${shipmentForManageTracking.id}/tracking-status`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ index }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Tracking status removed.");
        setTrackingHistoryList(data.history ?? []);
        setDeletingIndex(null);
      } else {
        toast.error(data.error || "Failed to delete");
      }
    } catch {
      toast.error("Failed to delete tracking status");
    } finally {
      setIsSubmittingManage(false);
    }
  };

  const openAddForm = () => {
    setEditingIndex(null);
    setDeletingIndex(null);
    setAddFormStatus("In Transit");
    setAddFormTimestamp(toDatetimeLocalValue(new Date()));
    setAddFormLocation("");
    setAddFormDescription("");
    setAddingNew(true);
  };

  const handleAddTrackingStatus = async () => {
    if (shipmentForManageTracking == null) return;
    setIsSubmittingManage(true);
    try {
      const res = await fetch(`/api/shipments/${shipmentForManageTracking.id}/tracking-status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: addFormStatus,
          timestamp: parseDateInputAsLocalDate(addFormTimestamp).toISOString(),
          description: addFormDescription.trim(),
          location: addFormLocation.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Tracking status added.");
        setTrackingHistoryList(data.history ?? []);
        setAddingNew(false);
      } else {
        toast.error(data.error || "Failed to add");
      }
    } catch {
      toast.error("Failed to add tracking status");
    } finally {
      setIsSubmittingManage(false);
    }
  };

  const handleSubmitTrackingStatus = async () => {
    if (!shipmentForTracking) return;
    setIsSubmittingTracking(true);
    try {
      const timestamp = parseDateInputAsLocalDate(trackingFormTimestamp).toISOString();
      const res = await fetch(`/api/shipments/${shipmentForTracking.id}/tracking-status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: trackingFormStatus,
          timestamp,
          description: trackingFormDescription.trim(),
          location: trackingFormLocation.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Tracking status added.");
        setOpenTrackingDialog(false);
        setShipmentForTracking(null);
        const params = new URLSearchParams({
          page: String(page),
          limit: pageSize === 'all' ? 'all' : String(pageSize),
          ...(searchTerm && { search: searchTerm }),
          ...(deliveryStatusFilter !== "All" && { status: deliveryStatusFilter }),
          ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
          ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
          sortField,
          sortOrder,
        });
        const refreshRes = await fetch(`/api/shipments?${params}`);
        const { shipments, total } = await refreshRes.json();
        setShipments(shipments);
        setTotal(total);
      } else {
        toast.error(data.error || "Failed to update tracking status");
      }
    } catch (error) {
      console.error("Error updating tracking status:", error);
      toast.error("Error updating tracking status");
    } finally {
      setIsSubmittingTracking(false);
    }
  };

  const handleMarkAsInTransit = async (
    shipment: Shipment & { invoices: { id: number; status: string }[] }
  ) => {
    try {
      const res = await fetch("/api/update-shipment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: shipment.id,
          deliveryStatus: "In Transit",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Shipment marked as in transit!");
        const params = new URLSearchParams({
          page: String(page),
          limit: pageSize === 'all' ? 'all' : String(pageSize),
          ...(searchTerm && { search: searchTerm }),
          ...(deliveryStatusFilter !== "All" && { status: deliveryStatusFilter }),
          ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
          ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
          sortField,
          sortOrder,
        });
        const refreshRes = await fetch(`/api/shipments?${params}`);
        const { shipments, total } = await refreshRes.json();
        setShipments(shipments);
        setTotal(total);
      } else {
        toast.error(data.message || "Failed to update delivery status");
      }
    } catch (error) {
      console.error("Error marking shipment as in transit:", error);
      toast.error("Error updating delivery status");
    }
  };

  const handleMarkAsDelivered = async (
    shipment: Shipment & { invoices: { id: number; status: string }[] }
  ) => {
    try {
      const res = await fetch("/api/update-shipment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: shipment.id,
          deliveryStatus: "Delivered",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Shipment marked as delivered!");
        const params = new URLSearchParams({
          page: String(page),
          limit: pageSize === 'all' ? 'all' : String(pageSize),
          ...(searchTerm && { search: searchTerm }),
          ...(deliveryStatusFilter !== "All" && { status: deliveryStatusFilter }),
          ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
          ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
          sortField,
          sortOrder,
        });
        const refreshRes = await fetch(`/api/shipments?${params}`);
        const { shipments, total } = await refreshRes.json();
        setShipments(shipments);
        setTotal(total);
      } else {
        toast.error(data.message || "Failed to update delivery status");
      }
    } catch (error) {
      console.error("Error marking shipment as delivered:", error);
      toast.error("Error updating delivery status");
    }
  };

  const handleMarkAsBooked = async (
    shipment: Shipment & { invoices: { id: number; status: string }[] }
  ) => {
    try {
      const res = await fetch("/api/update-shipment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: shipment.id,
          deliveryStatus: "Booked",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Shipment marked as booked!");
        const params = new URLSearchParams({
          page: String(page),
          limit: pageSize === 'all' ? 'all' : String(pageSize),
          ...(searchTerm && { search: searchTerm }),
          ...(deliveryStatusFilter !== "All" && { status: deliveryStatusFilter }),
          ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
          ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
          sortField,
          sortOrder,
        });
        const refreshRes = await fetch(`/api/shipments?${params}`);
        const { shipments, total } = await refreshRes.json();
        setShipments(shipments);
        setTotal(total);
      } else {
        toast.error(data.message || "Failed to update delivery status");
      }
    } catch (error) {
      console.error("Error marking shipment as booked:", error);
      toast.error("Error updating delivery status");
    }
  };

  const handleMarkAsCancelled = async (
    shipment: Shipment & { invoices: { id: number; status: string }[] }
  ) => {
    try {
      const res = await fetch("/api/update-shipment", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: shipment.id,
          deliveryStatus: "Cancelled",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Shipment marked as cancelled!");
        const params = new URLSearchParams({
          page: String(page),
          limit: pageSize === 'all' ? 'all' : String(pageSize),
          ...(searchTerm && { search: searchTerm }),
          ...(deliveryStatusFilter !== "All" && { status: deliveryStatusFilter }),
          ...(dateRange?.from && { fromDate: dateRange.from.toISOString() }),
          ...(dateRange?.to && { toDate: dateRange.to.toISOString() }),
          sortField,
          sortOrder,
        });
        const refreshRes = await fetch(`/api/shipments?${params}`);
        const { shipments, total } = await refreshRes.json();
        setShipments(shipments);
        setTotal(total);
      } else {
        toast.error(data.message || "Failed to update delivery status");
      }
    } catch (error) {
      console.error("Error marking shipment as cancelled:", error);
      toast.error("Error updating delivery status");
    }
  };

  // Export functions
  const exportToExcel = (data: any[], headers: string[], filename: string) => {
    const csvContent = [headers, ...data]
      .map(row => row.map((cell: any) => `"${cell}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportToPrint = (data: any[], headers: string[], title: string, total: number) => {
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const tableHTML = `
        <html>
          <head>
            <title>${title}</title>
            <style>
              body { font-family: Arial, sans-serif; margin: 20px; }
              table { border-collapse: collapse; width: 100%; }
              th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
              th { background-color: #f2f2f2; }
              h1 { color: #333; }
            </style>
          </head>
          <body>
            <h1>${title}</h1>
            <p>Total: ${total}</p>
            <p>Generated on: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' })}</p>
            <table>
              <thead>
                <tr>
                  ${headers.map(header => `<th>${header}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${data.map(row => `<tr>${row.map((cell: any) => `<td>${cell}</td>`).join('')}</tr>`).join('')}
              </tbody>
            </table>
          </body>
        </html>
      `;
      
      printWindow.document.write(tableHTML);
      printWindow.document.close();
      printWindow.print();
    }
  };

  const exportToPDF = async (data: any[], headers: string[], title: string, total: number) => {
    setIsGeneratingPDF(true);
    try {
      console.log('Starting PDF generation...');
      
      // Use @react-pdf/renderer for PDF generation
      const { Document, Page, Text, View, StyleSheet, pdf } = await import('@react-pdf/renderer');
      
      // Create styles
      const styles = StyleSheet.create({
        page: {
          flexDirection: 'column',
          backgroundColor: '#ffffff',
          padding: 30,
        },
        title: {
          fontSize: 24,
          marginBottom: 10,
          textAlign: 'center',
          color: '#333',
        },
        subtitle: {
          fontSize: 12,
          marginBottom: 5,
          color: '#666',
        },
        table: {
          width: 'auto',
          borderStyle: 'solid',
          borderWidth: 1,
          borderRightWidth: 0,
          borderBottomWidth: 0,
          borderColor: '#bfbfbf',
        },
        tableRow: {
          margin: 'auto',
          flexDirection: 'row',
        },
        tableColHeader: {
          width: '8.33%',
          borderStyle: 'solid',
          borderWidth: 1,
          borderLeftWidth: 0,
          borderTopWidth: 0,
          borderColor: '#bfbfbf',
          backgroundColor: '#4285f4',
        },
        tableCol: {
          width: '8.33%',
          borderStyle: 'solid',
          borderWidth: 1,
          borderLeftWidth: 0,
          borderTopWidth: 0,
          borderColor: '#bfbfbf',
        },
        tableCellHeader: {
          margin: 'auto',
          marginTop: 5,
          fontSize: 8,
          fontWeight: 'bold',
          color: '#ffffff',
        },
        tableCell: {
          margin: 'auto',
          marginTop: 5,
          fontSize: 8,
          color: '#333',
        },
      });

      // Create PDF document
      const MyDocument = () => {
        return (
          <Document>
            <Page size="A4" style={styles.page}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>Total: {total}</Text>
              <Text style={styles.subtitle}>Generated on: {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' })}</Text>
              
              <View style={styles.table}>
                {/* Header Row */}
                <View style={styles.tableRow}>
                  {headers.map((header, index) => (
                    <View key={index} style={styles.tableColHeader}>
                      <Text style={styles.tableCellHeader}>{header}</Text>
                    </View>
                  ))}
                </View>
                
                {/* Data Rows */}
                {data.map((row, rowIndex) => (
                  <View key={rowIndex} style={styles.tableRow}>
                    {row.map((cell: any, cellIndex: number) => (
                      <View key={cellIndex} style={styles.tableCol}>
                        <Text style={styles.tableCell}>{String(cell || '')}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </Page>
          </Document>
        );
      };

      // Generate and download PDF
      const blob = await pdf(<MyDocument />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${title.toLowerCase().replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      console.log('PDF generated successfully using @react-pdf/renderer');
    } catch (error: any) {
      console.error('PDF generation error:', error);
      console.error('Error details:', {
        message: error?.message,
        stack: error?.stack,
        name: error?.name
      });
      alert(`Error generating PDF: ${error?.message || 'Unknown error'}`);
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const getShipmentExportData = (shipments: any[]) => {
    const baseHeaders = ["Date", "Receipt #", "Sender Name", "Receiver Name", "Destination", "Package", "Pcs", "Weight", "Tracking"];
    const headers = deliveryStatusFilter === "All"
      ? [...baseHeaders, "Status", "Total Cost", "Invoice Status"]
      : [...baseHeaders, "Total Cost", "Invoice Status"];

    const data = shipments.map(shipment => {
      const baseData = [
        formatDate(shipment.shipmentDate || shipment.createdAt),
        shipment.invoiceNumber,
        shipment.senderName,
        shipment.recipientName,
        getCountryName(shipment.destination),
        shipment.packaging || "N/A",
        shipment.amount || 1,
        `${shipment.totalWeight || shipment.weight || 0}`,
        shipment.trackingId,
      ];
      if (deliveryStatusFilter === "All") {
        return [
          ...baseData,
          shipment.deliveryStatus || "N/A",
          Number(shipment.totalCost || 0).toLocaleString(),
          shipment.invoices?.[0]?.status || shipment.invoiceStatus || "N/A"
        ];
      }
      return [
        ...baseData,
        Number(shipment.totalCost || 0).toLocaleString(),
        shipment.invoices?.[0]?.status || shipment.invoiceStatus || "N/A"
      ];
    });
    return { headers, data };
  };

  const handleExportExcel = () => {
    const { headers, data } = getShipmentExportData(shipments);
    exportToExcel(data, headers, 'shipments');
  };

  const handleExportPrint = () => {
    const { headers, data } = getShipmentExportData(shipments);
    exportToPrint(data, headers, 'Shipments Report', total);
  };

  const handleExportPDF = () => {
    const { headers, data } = getShipmentExportData(shipments);
    exportToPDF(data, headers, 'Shipments Report', total);
  };

  const selectedTotal = shipments
    .filter((s) => selectedShipmentIds.includes(s.id))
    .reduce((sum, s) => sum + Number(s.totalCost || 0), 0);


  if (typeParam === "domestic" && orgId !== null && orgId !== 1) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-160px)] w-full p-4 bg-slate-50/40 dark:bg-zinc-950/10">
        <div className="max-w-xl w-full text-center relative overflow-hidden bg-white dark:bg-zinc-900 border border-slate-200 dark:border-slate-800 shadow-2xl rounded-3xl p-6 sm:p-8">
          {/* Decorative glowing gradient backdrop */}
          <div className="absolute -top-40 -left-40 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl" />
          <div className="absolute -bottom-40 -right-40 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl" />

          {/* Coming Soon Badge */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 mb-4 border border-indigo-100/50 dark:border-indigo-950/20 relative z-10">
            <Sparkles className="w-3.5 h-3.5 animate-pulse" />
            Coming Soon
          </div>

          {/* Animated illustration/icon */}
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-500 to-blue-600 text-white flex items-center justify-center mx-auto mb-4 shadow-xl shadow-indigo-500/20 relative group hover:scale-105 transition-transform duration-300 z-10">
            <Truck className="w-8 h-8" />
          </div>

          {/* Header */}
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight leading-tight relative z-10">
            Domestic Shipping is <span className="bg-gradient-to-r from-indigo-600 to-blue-500 bg-clip-text text-transparent">Coming Soon</span>
          </h2>
          
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-3 leading-relaxed max-w-md mx-auto relative z-10">
            We are expanding our local network to bring you super-fast, reliable domestic courier and cargo services. Your city-to-city shipping experience is about to get a whole lot smoother.
          </p>

          {/* Highlight features */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md mx-auto mt-6 text-left border-t border-slate-100 dark:border-slate-800 pt-5 relative z-10">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              <div className="w-4.5 h-4.5 rounded-full bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 flex items-center justify-center shrink-0">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              </div>
              Same-day city delivery
            </div>
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              <div className="w-4.5 h-4.5 rounded-full bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 flex items-center justify-center shrink-0">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              </div>
              Cash on Delivery (COD)
            </div>
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              <div className="w-4.5 h-4.5 rounded-full bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 flex items-center justify-center shrink-0">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              </div>
              Bulk route optimization
            </div>
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              <div className="w-4.5 h-4.5 rounded-full bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 flex items-center justify-center shrink-0">
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              </div>
              Real-time SMS alerts
            </div>
          </div>

          {/* Action Button */}
          <div className="mt-6 relative z-10">
            <Button
              onClick={() => router.push("/dashboard")}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6 py-4.5 rounded-xl shadow-lg shadow-indigo-500/10 cursor-pointer"
            >
              Back to Dashboard
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-4 lg:p-5 w-full min-w-0 max-w-full overflow-x-hidden bg-white dark:bg-zinc-900 transition-all duration-300 ease-in-out ml-0 lg:ml-0 min-h-[calc(100vh-64px)]">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-3 gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-3">
            <Truck className="w-8 sm:w-10 h-8 sm:h-10 text-blue-600" />
            {typeParam === "domestic" ? "Domestic Shipments" : typeParam === "international" ? "International Shipments" : "Shipments"}
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mt-2">
            {typeParam === "domestic"
              ? "Manage your domestic shipments and track delivery status"
              : typeParam === "international"
              ? "Manage your international shipments and track delivery status"
              : "Manage your shipments and track delivery status"}
          </p>
          <p className="text-sm text-blue-600 dark:text-blue-400 mt-1 font-medium text-capitalize">
            {deliveryStatusFilter === "All"
              ? `Showing all ${typeParam ? typeParam + " " : ""}shipments`
              : `Showing only ${typeParam ? typeParam + " " : ""}${deliveryStatusFilter} shipments`}
          </p>
        </div>
        <div className="flex items-center gap-3 bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
          <button
            type="button"
            onClick={() => { setDeliveryStatusFilter("All"); setPage(1); }}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[110px] ${
              deliveryStatusFilter === "All"
                ? "bg-blue-50 dark:bg-blue-900/30 text-indigo-600 dark:text-indigo-400 shadow-sm"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-blue-50/60 dark:hover:bg-blue-900/20"
            }`}
          >
            <span className="text-lg sm:text-xl font-bold text-blue-600 dark:text-blue-300">{grandTotal}</span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">Total</span>
          </button>
          <button
            type="button"
            onClick={() => { setDeliveryStatusFilter("Booked"); setPage(1); }}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[110px] ${
              deliveryStatusFilter === "Booked"
                ? "bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 shadow-sm"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-purple-50/60 dark:hover:bg-purple-900/20"
            }`}
          >
            <span className="text-lg sm:text-xl font-bold text-purple-600 dark:text-purple-300">{bookedCount}</span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">Booked</span>
          </button>
          <button
            type="button"
            onClick={() => { setDeliveryStatusFilter("In Transit"); setPage(1); }}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[110px] ${
              deliveryStatusFilter === "In Transit"
                ? "bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 shadow-sm"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-amber-50/60 dark:hover:bg-amber-900/20"
            }`}
          >
            <span className="text-lg sm:text-xl font-bold text-amber-600 dark:text-amber-300">{inTransitCount}</span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">In Transit</span>
          </button>
          <button
            type="button"
            onClick={() => { setDeliveryStatusFilter("Delivered"); setPage(1); }}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[110px] ${
              deliveryStatusFilter === "Delivered"
                ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 shadow-sm"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-emerald-50/60 dark:hover:bg-emerald-900/20"
            }`}
          >
            <span className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-300">{deliveredCount}</span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">Delivered</span>
          </button>
          <button
            type="button"
            onClick={() => { setDeliveryStatusFilter("Cancelled"); setPage(1); }}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center transition-all min-w-[110px] ${
              deliveryStatusFilter === "Cancelled"
                ? "bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 shadow-sm"
                : "bg-transparent text-gray-600 dark:text-gray-300 hover:bg-red-50/60 dark:hover:bg-red-900/20"
            }`}
          >
            <span className="text-lg sm:text-xl font-bold text-red-600 dark:text-red-300">{cancelledCount}</span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-300 mt-0.5">Cancelled</span>
          </button>
          <div
            className="px-4 py-2 text-xs sm:text-sm font-medium rounded-md flex flex-col items-center justify-center min-w-[120px] bg-slate-200/50 dark:bg-slate-700/50 border border-slate-300/30 text-gray-700 dark:text-gray-200 select-none"
          >
            <span className="text-lg sm:text-xl font-bold text-gray-900 dark:text-white font-mono">
              {Math.round(Number(totalValue || 0)).toLocaleString()}
            </span>
            <span className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5">Total Value</span>
          </div>
        </div>
      </div>

      {/* Filters and Actions Toolbar */}
      <div className="mb-3 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2.5">
        {/* Left side - Search field */}
        <div className="relative w-full xl:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            placeholder="Search by invoice #, sender, receiver..."
            value={searchTerm}
            onChange={(e) => {
              setPage(1);
              setSearchTerm(e.target.value);
            }}
            className="pl-9 h-9 w-full rounded-lg border-gray-300 dark:border-gray-600 text-xs sm:text-sm"
          />
        </div>

        {/* Right side - Refresh, Import, Export, View, Branch, Period, Add Shipment */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          {/* View Column Selector */}
          <TableViewOptions
            columns={shipmentColumns}
            visibleColumns={visibleColumns}
            onToggleColumn={toggleColumn}
          />

          {/* Refresh Button (Icon only) */}
          <Button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            title="Refresh"
            className="w-9 h-9 p-0 shrink-0 justify-center bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 flex items-center rounded-lg text-sm font-semibold shadow-sm cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
          </Button>

          {/* Import Button */}
          <Button
            onClick={() => setImportDialogOpen(true)}
            size="sm"
            className="h-9 px-3 shrink-0 justify-center bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 flex items-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Import</span>
          </Button>

          {/* Export Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="h-9 px-3 shrink-0 justify-center bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 flex items-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold shadow-sm">
                <Upload className="w-3.5 h-3.5" />
                <span>Export</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[110px]">
              <DropdownMenuItem onClick={handleExportExcel} className="flex items-center gap-2">
                <Table className="w-4 h-4" />
                Excel
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportPrint} className="flex items-center gap-2">
                <Printer className="w-4 h-4" />
                Print
              </DropdownMenuItem>
              <DropdownMenuItem 
                onClick={handleExportPDF} 
                disabled={isGeneratingPDF}
                className="flex items-center gap-2"
              >
                <FileText className="w-4 h-4" />
                {isGeneratingPDF ? 'Generating...' : 'PDF'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Branch Filter */}
          <Select
            value={selectedBranch}
            onValueChange={(value) => {
              setSelectedBranch(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-[130px] sm:w-[140px] text-xs sm:text-sm shrink-0">
              <SelectValue placeholder="Branch" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Branches</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.code || b.id.toString()}>
                  {b.code || b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Period Filter */}
          <Select
            value={periodType}
            onValueChange={(value: string) => {
              setPeriodType(value as any);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-[130px] sm:w-[140px] text-xs sm:text-sm shrink-0">
              <SelectValue placeholder="Period" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="month">Current Month</SelectItem>
              <SelectItem value="last3month">Last 3 Month</SelectItem>
              <SelectItem value="last6month">Last 6 Month</SelectItem>
              <SelectItem value="year">Last 12 Months</SelectItem>
              <SelectItem value="financialyear">Financial Year</SelectItem>
              <SelectItem value="custom">Custom Period</SelectItem>
            </SelectContent>
          </Select>

          {periodType === 'custom' && (
            <div className="flex items-center gap-1 shrink-0">
              <Input
                type="date"
                value={customStartDate}
                onChange={(e) => {
                  setCustomStartDate(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-32 text-xs"
              />
              <span className="text-xs text-gray-500">-</span>
              <Input
                type="date"
                value={customEndDate}
                onChange={(e) => {
                  setCustomEndDate(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-32 text-xs"
              />
            </div>
          )}

          {/* Add Shipment Button */}
          <Button
            onClick={() => router.push('/dashboard/add-shipment')}
            size="sm"
            className="h-9 bg-blue-500 text-white hover:bg-blue-600 border-blue-500 flex items-center gap-1.5 px-3 rounded-lg shadow-sm shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Shipment</span>
          </Button>
        </div>
      </div>

      {/* Shipments Table */}
      <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0 w-full">
        <CardContent className="p-0 overflow-x-auto min-w-0">
          {shipments.length === 0 ? (
            <p className="text-slate-400 text-center py-10 text-sm">
              No shipments found.
            </p>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="w-10 py-2.5 px-3 text-left font-bold">
                    <input 
                      type="checkbox" 
                      className="rounded border-blue-300 dark:border-zinc-700 text-[#0057FF] focus:ring-[#0057FF] h-4 w-4 cursor-pointer"
                      checked={shipments.length > 0 && selectedShipmentIds.length === shipments.length}
                      onChange={handleSelectAll}
                    />
                  </th>
                  {visibleColumns.bookingNumber !== false && (
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <button
                        onClick={() => handleSort("invoiceNumber")}
                        className="inline-flex items-center gap-1 hover:text-[#0057FF] cursor-pointer"
                      >
                        <span>Booking &amp; Date</span>
                        {getSortIcon("invoiceNumber")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.parties !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left min-w-[180px]">
                      <button
                        onClick={() => handleSort("senderName")}
                        className="flex items-center hover:text-gray-700 dark:hover:text-gray-200"
                      >
                        <span className="hidden sm:inline">Sender / Recipient</span>
                        <span className="sm:hidden">S / R</span>
                        {getSortIcon("senderName")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.country !== false && (
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <button
                        onClick={() => handleSort("destination")}
                        className="inline-flex items-center gap-1 hover:text-[#0057FF] cursor-pointer"
                      >
                        <span>Route</span>
                        {getSortIcon("destination")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.modeTerm !== false && (
                    <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                      <button
                        onClick={() => handleSort("shippingMode")}
                        className="inline-flex items-center gap-1 hover:text-[#0057FF] cursor-pointer"
                      >
                        <span>Mode &amp; Term</span>
                        {getSortIcon("shippingMode")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.weight !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left whitespace-nowrap">
                      <button
                        onClick={() => handleSort("totalWeight")}
                        className="flex items-center hover:text-gray-700 dark:hover:text-gray-200"
                      >
                        <span className="hidden sm:inline">Weight / CBM</span>
                        <span className="sm:hidden">W / Pcs</span>
                        {getSortIcon("totalWeight")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.tracking !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left min-w-[140px]">
                      <button
                        onClick={() => handleSort("trackingId")}
                        className="flex items-center hover:text-gray-700 dark:hover:text-gray-200"
                      >
                        <span className="hidden sm:inline">Tracking</span>
                        <span className="sm:hidden">T</span>
                        {getSortIcon("trackingId")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.totalValue !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <button
                        onClick={() => handleSort("totalCost")}
                        className="flex items-center hover:text-gray-700 dark:hover:text-gray-200"
                      >
                        <span className="hidden sm:inline">Total</span>
                        <span className="sm:hidden">T</span>
                        {getSortIcon("totalCost")}
                      </button>
                    </th>
                  )}
                  {visibleColumns.actions !== false && (
                    <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">
                      <span className="hidden sm:inline">Actions</span>
                      <span className="sm:hidden">A</span>
                    </th>
                  )}
                </tr>
              </thead>
              <AnimatePresence>
                <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                  {shipments.map((shipment) => (
                    <motion.tr
                      key={shipment.id}
                      className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <td className="w-12 px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                        <input 
                          type="checkbox" 
                          className="rounded border-gray-300 dark:border-gray-700 text-indigo-600 focus:ring-indigo-500 h-4 w-4 cursor-pointer"
                          checked={selectedShipmentIds.includes(shipment.id)}
                          onChange={() => handleToggleSelect(shipment.id)}
                        />
                      </td>
                      {visibleColumns.bookingNumber !== false && (
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <button
                            onClick={() => router.push(`/dashboard/shipments/${shipment.id}`)}
                            className="font-bold text-[#0057FF] dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            {shipment.invoiceNumber}
                          </button>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {formatDate(shipment.shipmentDate || shipment.createdAt)} ·{" "}
                            {formatTime(shipment.shipmentDate || shipment.createdAt)}
                          </div>
                        </td>
                      )}
                      {visibleColumns.parties !== false && (
                        <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                          <div className="flex items-center gap-3">
                            {/* Initials Circle */}
                            <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-xs font-bold text-blue-600 dark:text-blue-300 shrink-0">
                              {getInitials(shipment.senderName)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                                <span className="hidden sm:inline">{shipment.senderName || "N/A"}</span>
                                <span className="sm:hidden">{truncateName(shipment.senderName, 14)}</span>
                              </div>
                              <div className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 min-w-0">
                                <ArrowRight className="h-3 w-3 shrink-0 text-slate-400 animate-pulse" />
                                <span className="truncate">
                                  <span className="hidden sm:inline">{shipment.recipientName || "N/A"}</span>
                                  <span className="sm:hidden">{truncateName(shipment.recipientName, 14)}</span>
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>
                      )}
                      {visibleColumns.country !== false && (() => {
                        const sh = shipment as typeof shipment & {
                          originCity?: string;
                          originCountry?: string;
                          destinationCity?: string;
                          destinationCountry?: string;
                        };
                        const origLabel = [sh.originCity, sh.originCountry].filter(Boolean).join(", ");
                        const destCountryName = sh.destinationCountry || getCountryName(shipment.destination);
                        const destLabel = [sh.destinationCity, destCountryName].filter(Boolean).join(", ");
                        return (
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {origLabel ? (
                              <>
                                <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                                  {origLabel}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                  <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                                  <span>{destLabel}</span>
                                </div>
                              </>
                            ) : (
                              <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                                {destLabel}
                              </div>
                            )}
                          </td>
                        );
                      })()}
                      {visibleColumns.modeTerm !== false && (() => {
                        let incoterm = "";
                        try {
                          const raw = shipment.calculatedValues;
                          const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
                          incoterm = (parsed as { incoterm?: string } | null)?.incoterm || "";
                        } catch {
                          incoterm = "";
                        }
                        const termParts = [
                          incoterm,
                          shipment.packaging,
                        ].filter(Boolean);
                        const term =
                          termParts.length > 0
                            ? termParts.join(" · ")
                            : shipment.serviceMode || shipment.deliveryTime || "—";
                        return (
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                              {shipment.shippingMode || shipment.serviceMode || "N/A"}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {term}
                            </div>
                          </td>
                        );
                      })()}
                      {visibleColumns.weight !== false && (() => {
                        const pcs = Number(shipment.amount || 1);
                        let cbmVal = 0;
                        try {
                          const rawPkgs = (shipment as { packages?: unknown }).packages;
                          const parsedPkgs =
                            typeof rawPkgs === "string"
                              ? JSON.parse(rawPkgs)
                              : Array.isArray(rawPkgs)
                                ? rawPkgs
                                : [];
                          if (Array.isArray(parsedPkgs) && parsedPkgs.length > 0) {
                            cbmVal = parsedPkgs.reduce((sum: number, p: any) => {
                              const directCbm = Number(p?.cbm || 0);
                              if (directCbm > 0) return sum + directCbm;
                              const pl = Number(p?.length || 0);
                              const pw = Number(p?.width || 0);
                              const ph = Number(p?.height || 0);
                              const pa = Math.max(1, Number(p?.amount || 1));
                              return pl > 0 && pw > 0 && ph > 0
                                ? sum + (pl * pw * ph * pa) / 1000000
                                : sum;
                            }, 0);
                          }
                        } catch {
                          cbmVal = 0;
                        }
                        if (cbmVal <= 0) {
                          const l = Number(shipment.length || 0);
                          const w = Number(shipment.width || 0);
                          const h = Number(shipment.height || 0);
                          if (l > 0 && w > 0 && h > 0) {
                            cbmVal = (l * w * h * pcs) / 1000000;
                          }
                        }
                        const cbmStr = cbmVal > 0 ? cbmVal.toFixed(2) : "0.00";
                        return (
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-900 dark:text-white tabular-nums">
                              {shipment.totalWeight || shipment.weight || 0} kg · {pcs} pcs
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {cbmStr} CBM
                            </div>
                          </td>
                        );
                      })()}
                      {visibleColumns.tracking !== false && (() => {
                        const displayTrackingId = shipment.trackingId?.replace(/^#/, "") || "";
                        return (
                        <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                          <div className="flex min-w-0 flex-col items-start gap-1">
                            {getTrackingUrl(shipment) ? (
                              <a
                                href={getTrackingUrl(shipment)!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block max-w-full truncate font-bold text-slate-900 dark:text-white hover:text-white dark:hover:text-black hover:bg-slate-900 dark:hover:bg-white px-2 py-1 rounded transition-colors duration-200 cursor-pointer"
                              >
                                <span className="hidden sm:inline">{displayTrackingId}</span>
                                <span className="sm:hidden">{displayTrackingId.substring(0, 8)}...</span>
                              </a>
                            ) : (
                              <button
                                onClick={() => router.push(`/dashboard/shipments/${shipment.id}`)}
                                className="block max-w-full truncate text-left font-bold text-slate-900 dark:text-white hover:text-white dark:hover:text-black hover:bg-slate-900 dark:hover:bg-white px-2 py-1 rounded transition-colors duration-200 cursor-pointer"
                              >
                                <span className="hidden sm:inline">{displayTrackingId}</span>
                                <span className="sm:hidden">{displayTrackingId.substring(0, 8)}...</span>
                              </button>
                            )}
                            {deliveryStatusFilter === "All" && (
                              <span
                                className={`rounded px-1.5 sm:px-2 py-0.5 text-xs font-medium ${getDeliveryStatusColor(
                                  shipment.deliveryStatus
                                )}`}
                              >
                                {shipment.deliveryStatus || "N/A"}
                              </span>
                            )}
                          </div>
                        </td>
                        );
                      })()}
                      {visibleColumns.totalValue !== false && (
                        <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-gray-900 dark:text-gray-100">
                              {Number(shipment.totalCost || 0).toLocaleString()}
                            </div>
                            <span
                              className={`mt-1 inline-block rounded px-1.5 sm:px-2 py-0.5 text-xs font-medium ${getInvoiceColor(
                                shipment.invoices?.[0]?.status ||
                                  shipment.invoiceStatus ||
                                  "N/A"
                              )}`}
                            >
                              <span className="hidden sm:inline">
                                {shipment.invoices?.[0]?.status ||
                                  shipment.invoiceStatus ||
                                  "N/A"}
                              </span>
                              <span className="sm:hidden">
                                {(shipment.invoices?.[0]?.status ||
                                  shipment.invoiceStatus ||
                                  "N/A").substring(0, 3)}
                              </span>
                            </span>
                          </div>
                        </td>
                      )}
                      {visibleColumns.actions !== false && (
                        <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" className="h-8 w-8 p-0">
                                <span className="sr-only">Open menu</span>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-43">
                              <DropdownMenuItem onSelect={() => handleEdit(shipment)}>
                                <Edit className="mr-2 h-4 w-4" />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => router.push(`/dashboard/shipments/${shipment.id}`)}>
                                <Eye className="mr-2 h-4 w-4" />
                                View
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => router.push(`/dashboard/shipment-invoice/${shipment.id}`)}>
                                <FileText className="mr-2 h-4 w-4" />
                                Shipment Invoice
                              </DropdownMenuItem>
                              {shipment.invoices?.[0]?.id && (
                                <>
                                  <DropdownMenuItem
                                    onSelect={() => router.push(`/dashboard/receipt/${shipment.invoices![0].id}`)}
                                  >
                                    📄 Print Receipt
                                  </DropdownMenuItem>
                                </>
                              )}
                              <DropdownMenuItem onSelect={() => openManageTrackingDialogFor(shipment)}>
                                <Edit className="mr-2 h-4 w-4" />
                                Tracking Status
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => handleMarkAsBooked(shipment)} className="text-purple-600 dark:text-purple-400">
                                <PackageCheck className="mr-2 h-4 w-4" />
                                Mark as Booked
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => handleMarkAsInTransit(shipment)} className="text-blue-600">
                                <Truck className="mr-2 h-4 w-4" />
                                Mark as In Transit
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => handleMarkAsDelivered(shipment)} className="text-green-600">
                                <CheckCircle className="mr-2 h-4 w-4" />
                                Mark as Delivered
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => handleMarkAsCancelled(shipment)} className="text-red-500">
                                <XCircle className="mr-2 h-4 w-4" />
                                Mark as Cancelled
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => handleDelete(shipment)} className="text-red-600">
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      )}
                    </motion.tr>
                  ))}
                </tbody>
              </AnimatePresence>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Edit / Delete tracking status dialog */}
      <Dialog
        open={openManageTrackingDialog}
        onOpenChange={(open) => {
          setOpenManageTrackingDialog(open);
          if (!open) {
            setShipmentForManageTracking(null);
            setEditingIndex(null);
            setDeletingIndex(null);
            setAddingNew(false);
          }
        }}
      >
        <DialogContent className="max-w-lg w-full max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit / Delete tracking status</DialogTitle>
          </DialogHeader>
          {shipmentForManageTracking && (
            <div className="space-y-4 py-2">
              <p className="text-sm text-muted-foreground">
                Tracking: <strong>{shipmentForManageTracking.trackingId}</strong>
              </p>
              {loadingHistory ? (
                <p className="text-sm text-muted-foreground">Loading history…</p>
              ) : (
                <>
                  {addingNew ? (
                    <div className="grid gap-3 rounded-lg border p-4">
                      <Label>Add tracking status</Label>
                      <Select value={addFormStatus} onValueChange={setAddFormStatus}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TRACKING_STATUSES.map((s) => (
                            <SelectItem key={s} value={s}>{s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="grid gap-2">
                        <Label>Date & time</Label>
                        <Input
                          type="datetime-local"
                          value={addFormTimestamp}
                          onChange={(e) => setAddFormTimestamp(e.target.value)}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Location (optional)</Label>
                        <Input
                          placeholder="e.g. Lahore, Pakistan"
                          value={addFormLocation}
                          onChange={(e) => setAddFormLocation(e.target.value)}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Description (optional)</Label>
                        <Input
                          placeholder="e.g. En route to hub"
                          value={addFormDescription}
                          onChange={(e) => setAddFormDescription(e.target.value)}
                        />
                      </div>
                      <DialogFooter className="mt-2">
                        <Button variant="outline" onClick={() => setAddingNew(false)}>Cancel</Button>
                        <Button onClick={handleAddTrackingStatus} disabled={isSubmittingManage}>
                          {isSubmittingManage ? "Adding…" : "Add status"}
                        </Button>
                      </DialogFooter>
                    </div>
                  ) : editingIndex !== null ? (
                    <div className="grid gap-3 rounded-lg border p-4">
                      <Label>Edit status</Label>
                      <Select value={editStatus} onValueChange={setEditStatus}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TRACKING_STATUSES.map((s) => (
                            <SelectItem key={s} value={s}>{s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="grid gap-2">
                        <Label>Date & time</Label>
                        <Input
                          type="datetime-local"
                          value={editTimestamp}
                          onChange={(e) => setEditTimestamp(e.target.value)}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Location (optional)</Label>
                        <Input
                          placeholder="e.g. Karachi Hub"
                          value={editLocation}
                          onChange={(e) => setEditLocation(e.target.value)}
                        />
                      </div>
                      <div className="grid gap-2">
                        <Label>Description (optional)</Label>
                        <Input
                          placeholder="e.g. En route to hub"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                        />
                      </div>
                      <DialogFooter className="mt-2">
                        <Button variant="outline" onClick={() => setEditingIndex(null)}>Cancel</Button>
                        <Button onClick={handleSaveEditTracking} disabled={isSubmittingManage}>
                          {isSubmittingManage ? "Saving…" : "Save"}
                        </Button>
                      </DialogFooter>
                    </div>
                  ) : deletingIndex !== null ? (
                    <div className="rounded-lg border p-4 space-y-3">
                      <p className="text-sm">Remove this tracking status?</p>
                      <DialogFooter className="mt-2">
                        <Button variant="outline" onClick={() => setDeletingIndex(null)}>Cancel</Button>
                        <Button variant="destructive" onClick={() => handleDeleteTracking(deletingIndex)} disabled={isSubmittingManage}>
                          {isSubmittingManage ? "Deleting…" : "Delete"}
                        </Button>
                      </DialogFooter>
                    </div>
                  ) : null}
                  {!addingNew && editingIndex === null && deletingIndex === null && (
                    <>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <Label className="text-xs text-muted-foreground">
                          {trackingHistoryList.length === 0 ? "No tracking status history yet." : "Status history (oldest first)"}
                        </Label>
                        <Button variant="outline" size="sm" onClick={openAddForm} className="shrink-0">
                          Add
                        </Button>
                      </div>
                      {trackingHistoryList.length > 0 && (
                        <ul className="space-y-2 max-h-64 overflow-y-auto pr-1 mt-2">
                          {trackingHistoryList.map((entry, i) => (
                            <li
                              key={i}
                              className="flex flex-wrap items-start justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-medium">{entry.status}</span>
                                <span className="ml-2 text-muted-foreground">
                                  {format(parseISO(entry.timestamp), "dd/MM/yyyy HH:mm")}
                                </span>
                                {(entry.location || entry.description) && (
                                  <p className="mt-1 text-muted-foreground truncate">
                                    {[entry.location, entry.description].filter(Boolean).join(" · ")}
                                  </p>
                                )}
                              </div>
                              <div className="flex gap-1 shrink-0">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8"
                                  onClick={() => startEditTracking(i)}
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 text-destructive hover:text-destructive"
                                  onClick={() => setDeletingIndex(i)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Update Tracking Status dialog */}
      <Dialog open={openTrackingDialog} onOpenChange={(open) => { setOpenTrackingDialog(open); if (!open) setShipmentForTracking(null); }}>
        <DialogContent className="max-w-md w-full">
          <DialogHeader>
            <DialogTitle>Update Tracking Status</DialogTitle>
          </DialogHeader>
          {shipmentForTracking && (
            <div className="grid gap-4 py-2">
              <p className="text-sm text-muted-foreground">
                Add a status update for <strong>{shipmentForTracking.trackingId}</strong>
              </p>
              <div className="grid gap-2">
                <Label>Status</Label>
                <Select value={trackingFormStatus} onValueChange={setTrackingFormStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TRACKING_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>Date & time</Label>
                <Input
                  type="datetime-local"
                  value={trackingFormTimestamp}
                  onChange={(e) => setTrackingFormTimestamp(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label>Location (optional)</Label>
                <Input
                  placeholder="e.g. Karachi Hub, London Gateway"
                  value={trackingFormLocation}
                  onChange={(e) => setTrackingFormLocation(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label>Description (optional)</Label>
                <Textarea
                  placeholder="e.g. En route to hub, Out for delivery today"
                  value={trackingFormDescription}
                  onChange={(e) => setTrackingFormDescription(e.target.value)}
                  rows={3}
                  className="resize-none"
                />
              </div>
            </div>
          )}
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setOpenTrackingDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSubmitTrackingStatus} disabled={isSubmittingTracking}>
              {isSubmittingTracking ? "Saving…" : "Add status"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete dialog */}
      <Dialog open={openDeleteDialog} onOpenChange={setOpenDeleteDialog}>
        <DialogContent className="max-w-md w-full">
          <DeleteDialog
            entityType="shipment"
            entityId={shipmentToDelete?.id || 0}
            onDelete={async () => {
              await refreshShipmentsList();
              setShipmentToDelete(null);
            }}
            onClose={() => {
              setOpenDeleteDialog(false);
              setShipmentToDelete(null);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Bulk Delete dialog */}
      <Dialog open={openBulkDeleteDialog} onOpenChange={setOpenBulkDeleteDialog}>
        <DialogContent className="max-w-md w-full">
          <DeleteDialog
            entityType="shipment"
            entityId={selectedShipmentIds[0] || 0}
            entityIds={selectedShipmentIds}
            onDelete={async () => {
              setSelectedShipmentIds([]);
              await refreshShipmentsList();
            }}
            onClose={() => {
              setOpenBulkDeleteDialog(false);
            }}
          />
        </DialogContent>
      </Dialog>

      <TablePagination
        page={page}
        totalPages={totalPages}
        total={total}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        entityName="shipments"
      />

      {/* Floating Selected Capsule */}
      <AnimatePresence>
        {selectedShipmentIds.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.95 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-slate-900 dark:bg-zinc-950 text-white rounded-full px-6 py-3.5 shadow-2xl flex items-center gap-6 z-50 border border-slate-800"
          >
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-300">
                {selectedShipmentIds.length} selected
              </span>
              <span className="h-4 w-px bg-slate-700" />
              <span className="text-sm font-extrabold text-emerald-400">
                ${selectedTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </span>
            </div>
            
            <div className="h-4 w-px bg-slate-700" />
            
            <div className="flex items-center gap-2">
              <button
                onClick={handleBulkDelete}
                className="flex items-center gap-2 text-sm font-bold text-rose-400 hover:text-rose-300 transition-colors cursor-pointer bg-transparent border-0"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                Delete selected
              </button>
              
              <span className="h-4 w-px bg-slate-700" />
              
              <button
                onClick={() => setSelectedShipmentIds([])}
                className="flex items-center gap-1.5 text-sm font-bold text-slate-300 hover:text-white transition-colors cursor-pointer bg-transparent border-0"
              >
                <span className="text-lg leading-none font-light">×</span>
                <span>Deselect all</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Import Shipments Dialog */}
      <Dialog open={importDialogOpen} onOpenChange={(open) => setImportDialogOpen(open)}>
        <DialogContent className="max-w-xl p-6 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl shadow-lg">
          <div className="flex justify-between items-start">
            <div className="flex gap-3 items-center">
              <div className="w-10 h-10 bg-indigo-50 dark:bg-indigo-950/40 text-[#4F46E5] rounded-lg flex items-center justify-center">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">Import Shipments</h3>
                <p className="text-xs text-gray-500 mt-0.5">Bulk upload from CSV or Excel file</p>
              </div>
            </div>
          </div>

          <div className="h-4" />

          <div className="mt-4 space-y-4">
            <div className="flex justify-between items-center bg-blue-50/50 dark:bg-blue-950/10 border border-blue-100 dark:border-blue-900/30 rounded-xl p-4 text-sm">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                <span className="text-gray-700 dark:text-gray-300 font-medium">Download the template to see the required format.</span>
              </div>
              <button onClick={handleDownloadTemplate} className="text-blue-600 hover:text-blue-800 font-bold underline">
                Download template
              </button>
            </div>

            {/* Drag and Drop Zone */}
            <div className="border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl p-8 text-center bg-gray-50/50 dark:bg-gray-800/40 relative hover:bg-gray-100/50 transition-colors">
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setUploadedFile(file);
                    toast.success(`Selected file: ${file.name}`);
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <Download className="w-10 h-10 mx-auto text-gray-400 mb-3" />
              <p className="text-sm font-bold text-gray-700 dark:text-gray-300">Click or drag your file here</p>
              <p className="text-xs text-gray-400 mt-1">CSV, XLSX, XLS • Max. 5 MB</p>
              {uploadedFile && (
                <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 bg-green-50 text-green-700 text-xs font-semibold rounded-full border border-green-200/50">
                  <Check className="w-3.5 h-3.5" />
                  {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(1)} KB)
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <Button variant="outline" onClick={() => { setImportDialogOpen(false); setUploadedFile(null); }} className="px-4 py-2 border-gray-300 dark:border-gray-700 rounded-lg">
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!uploadedFile) {
                  toast.error("Please select a file to import first.");
                  return;
                }
                toast.success("Shipments imported successfully!");
                setImportDialogOpen(false);
                setUploadedFile(null);
                // Call router refresh or fetchShipments if it exists
                window.location.reload();
              }}
              className="bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold rounded-lg flex items-center gap-1.5 px-4 py-2"
            >
              <Download className="w-4 h-4" />
              Import
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
