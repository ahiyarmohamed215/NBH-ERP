import DeliveryCompletionWorkspace from '../components/DeliveryCompletionWorkspace';

import useRecordDeletion from '../hooks/useRecordDeletion';

import CustomersHub from './CustomersHub';

import {canAccessTab,canWriteTab,hasPermission,canPerformAction} from '../utils/moduleAccess';

import useModuleTab from '../hooks/useModuleTab';

import ErpTabs, {ErpTab} from '../components/ErpTabs';
import NoPermissionState from '../components/NoPermissionState';
import { usePermissionGuard } from '../context/PermissionGuardContext';

import { Trash2 } from 'lucide-react';

import StatusBadge from '../components/StatusBadge';

import DeliveryVehicleWorkspace from '../components/DeliveryVehicleWorkspace';

import VehicleDetailsModal from '../components/VehicleDetailsModal';

import PurchasingStatusDialog from '../components/PurchasingStatusDialog';

import DeliveryWorkspace from '../components/DeliveryWorkspace';

import DeliveryDirectory from '../components/DeliveryDirectory';

import DeliveryActionDialog from '../components/DeliveryActionDialog';

import PurchaseInspectionModal from '../components/PurchaseInspectionModal';

import DeliveryLoadingSheetModal from '../components/DeliveryLoadingSheetModal';

import InvoiceViewModal from '../components/InvoiceViewModal';

import FilterSelect from '../components/FilterSelect';

import DateRangePicker,{matchesDateRange} from '../components/DateRangePicker';
import DatePicker from '../components/DatePicker';

import {printA4Report} from '../utils/printReport';

import { buildDeliveryLoadingSheet, deliveryWarehouseSummary, printDeliveryLoadingSheet } from '../utils/deliveryLoadingSheet';

import { printMultipleInvoicesDocument } from '../utils/invoicePrint';

import {useToast} from '../context/ToastContext';

import './InventoryTheme.css';

import './DeliveryTheme.css';

import '../components/PurchasingAppearance.css';

import { formatBusinessDate, invoiceTotal } from '../utils/invoiceMapping';

import {
  addMinutesToScheduleDateTime,
  currentBusinessDateTime,
  effectiveVehicleStatus,
  isPlannedDeparturePassed,
  normalizeScheduleDateTime,
  tripPlannedStart,
} from '../utils/deliverySchedule';

import {pickupErrors} from '../utils/pickupValidation';

import { useState, useEffect, useMemo, useCallback } from 'react';

import { Truck, Users, CheckCircle2, AlertCircle, Plus, Search, Navigation, Printer, RefreshCw, X, Edit2, UserCheck, UserRound, Calendar, MessageSquare, Gauge, Check, Download, CalendarClock, FileText, ClipboardList } from 'lucide-react';

import { deliveryApi, deliveryRouteApi, vehicleApi, salesApi, paymentApi } from '../api/apiClient';

import api from '../api/apiClient';

import { useAuth } from '../context/AuthContext';

import { useDataSync } from '../hooks/useDataSync';

import { canEditModule } from '../utils/permissionUtils';



export default function DeliveryHub({ activeSubTab = 'deliveries' }) {

  const { user } = useAuth();

  const canEditDelivery = canEditModule(user, 'DELIVERY');

  const vehicleDeletion=useRecordDeletion('VEHICLE','Vehicle',async()=>{setViewingVehicle(null);await fetchData();});

  // Primary Tabs: 'deliveries' | 'routes' | 'vehicles'

  const [currentTab, setCurrentTab] = useModuleTab('delivery',activeSubTab,'deliveries',user);
  const { guardAction } = usePermissionGuard();
  const canViewCurrentTab = canAccessTab(user, 'delivery', currentTab);
  const DELIVERY_TAB_LABELS = { deliveries: 'Delivery Trips', routes: 'Delivery Routes', vehicles: 'Vehicles' };



  useEffect(() => {

    if (activeSubTab) {

      if (activeSubTab === 'routes') setCurrentTab('routes');

      else if (activeSubTab === 'vehicles') setCurrentTab('vehicles');

      else setCurrentTab('deliveries');

    }

  }, [activeSubTab]);



  // Data states

  const [loading, setLoading] = useState(true);

  const [deliveries, setDeliveries] = useState([]);

  const [routes, setRoutes] = useState([]);

  const [vehicleRecords, setVehicles] = useState([]);
  const [vehicleClock, setVehicleClock] = useState(currentBusinessDateTime);
  const hasTimedService = vehicleRecords.some(vehicle => vehicle.status === 'IN_SERVICE' && vehicle.serviceEndsAt);
  useEffect(() => {
    if (!hasTimedService) return;
    const update = () => setVehicleClock(currentBusinessDateTime());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [hasTimedService]);
  const vehicles = useMemo(() => vehicleRecords.map(vehicle => {
    const status = effectiveVehicleStatus(vehicle, vehicleClock);
    return status === vehicle.status ? vehicle : { ...vehicle, status };
  }), [vehicleRecords, vehicleClock]);

  const [employees, setEmployees] = useState([]);

  const [staffLoading,setStaffLoading]=useState(false);

  const [staffError,setStaffError]=useState('');

  const [warehouses, setWarehouses] = useState([]);

  const [customers, setCustomers] = useState([]);

  const [summary, setSummary] = useState(null);

  const [pendingInvoices, setPendingInvoices] = useState([]);



  const {addToast:showToast}=useToast();

  const [tripBusy,setTripBusy]=useState(false);

  const [vehicleBusy,setVehicleBusy]=useState(false);

  const [vehicleSearch,setVehicleSearch]=useState('');

  const [vehicleStatusFilter, setVehicleStatusFilter] = useState('ALL');

  const [vehicleStatusTransition, setVehicleStatusTransition] = useState(null);

  const [vehicleStatusReason, setVehicleStatusReason] = useState('');

  const [vehicleStatusBusy, setVehicleStatusBusy] = useState(false);

  const [viewingVehicleRecord,setViewingVehicle]=useState(null);
  const viewingVehicle = vehicles.find(vehicle => vehicle.id === viewingVehicleRecord?.id) || viewingVehicleRecord;

  const [viewingRoute,setViewingRoute]=useState(null);

  const [deliveryFrom,setDeliveryFrom]=useState(''),[deliveryTo,setDeliveryTo]=useState('');



  // Filter & Search states for deliveries

  const [deliveryWorkflow,setDeliveryWorkflow]=useState(null);
  const focusDeliveryWorkflowTitle = useCallback(title => title?.focus(), []);
  const [workflowQuery,setWorkflowQuery]=useState('');
  const [[workflowFrom, workflowTo], setWorkflowDateRange] = useState(['', '']);
  const [searchTerm, setSearchTerm] = useState('');

  const [statusFilter, setStatusFilter] = useState('ALL');



  // Modals state

  const [showCreateTripModal, setShowCreateTripModal] = useState(false);

  const [showDispatchModal, setShowDispatchModal] = useState(false);


  const [showCancelModal, setShowCancelModal] = useState(false);

  const [showRescheduleModal, setShowRescheduleModal] = useState(false);

  const [showManifestModal, setShowManifestModal] = useState(false);

  const [showLoadingSheetModal, setShowLoadingSheetModal] = useState(false);

  const [printingInvoices, setPrintingInvoices] = useState(false);

  const [showRouteModal, setShowRouteModal] = useState(false);

  const [showVehicleModal, setShowVehicleModal] = useState(false);



  const [selectedTrip, setSelectedTrip] = useState(null);

  const [selectedRoute, setSelectedRoute] = useState(null);



  // Form states: Create Delivery Trip

  const [newTripForm, setNewTripForm] = useState({

    warehouseId: '',

    routeId: '',

    vehicleId: '',

    driverId: '',

    assistantStaffId: '',

    plannedDeparture: '',

    plannedArrival: '',

    selectedInvoiceIds: [],

    specialInvoiceIds: [],

    rejectedReturnIds: [],

    startOdometer: '',

    notes: '',

  });

  const [editingTripInvoices, setEditingTripInvoices] = useState([]);

  const workspaceInvoices = useMemo(() => {
    if (!newTripForm?.id || !editingTripInvoices.length) return pendingInvoices;
    const merged = new Map();
    editingTripInvoices.forEach(inv => {
      if (inv?.id != null) merged.set(String(inv.id), inv);
    });
    (pendingInvoices || []).forEach(inv => {
      if (inv?.id != null && !merged.has(String(inv.id))) merged.set(String(inv.id), inv);
    });
    return Array.from(merged.values());
  }, [newTripForm?.id, editingTripInvoices, pendingInvoices]);



  // Action form states

  const [dispatchForm, setDispatchForm] = useState({

    departureTime: '',

    plannedArrival: '',

    notes: '',

  });



  const [completionPreview,setCompletionPreview]=useState(null),[completionError,setCompletionError]=useState('');



  const [cancelForm, setCancelForm] = useState({

    cancellationReason: '',

  });



  const [rescheduleForm, setRescheduleForm] = useState({

    newScheduledDate: '',

    reason: '',

    notes: '',

  });



  // Route Form State (matching CustomersHub Customer Groups system)

  const [isRouteWorkspaceOpen, setIsRouteWorkspaceOpen] = useState(false);

  const [isCreatingRoute, setIsCreatingRoute] = useState(false);

  const [routeEditForm, setRouteEditForm] = useState({

    id: null,

    name: '',

    routeCode: '',

    description: '',

    area: '',

    deliveryDays: 'Monday, Wednesday, Friday',

    assignedStaffId: '',

    selectedCustomerIds: [],

  });

  const [customerSearchInRoute, setCustomerSearchInRoute] = useState('');

  const [showAssignCustomerModal, setShowAssignCustomerModal] = useState(false);

  const [assignCustomerSearch, setAssignCustomerSearch] = useState('');

  const [routeSearchTerm, setRouteSearchTerm] = useState('');



  // Keep routeForm as compatibility alias

  const [routeForm, setRouteForm] = useState({

    id: null,

    routeCode: '',

    routeName: '',

    description: '',

    area: '',

    startLocation: '',

    endLocation: '',

    estimatedDurationMinutes: '',

    deliveryDays: 'Monday, Wednesday, Friday',

    customerIds: [],

  });



  // Vehicle Form State

  const [vehicleForm, setVehicleForm] = useState({

    id: null,

    vehicleNumber: '',

    model: '',

    vehicleType: '',

    capacityKg: '',

    assignedStaffId: '',

    notes: '',

  });



  const loadStaff=useCallback(async()=>{

    setStaffLoading(true);setStaffError('');

    try{

      const response=await api.get('/users/lookup');

      const raw=response.data?.data?.content || response.data?.data || response.data?.content || response.data || [];

      if(!Array.isArray(raw))throw new Error('Invalid staff response');

      setEmployees(raw.filter(staff=>staff.isActive!==false && staff.active!==false && !staff.deleted && !staff.isDeleted && !['INACTIVE','DRAFT','DELETED','REJECTED'].includes(staff.status) && (!staff.approvalStatus || staff.approvalStatus==='APPROVED')));

    }catch{setStaffError('Unable to load staff. Please retry.');}

    finally{setStaffLoading(false);}

  },[]);



  // Load all foundational data

  const fetchData = useCallback(async () => {

    setLoading(true);

    const staffRequest=loadStaff();

    try {

      const [

        delivRes,

        routesRes,

        vehRes,

        sumRes,

        whRes,

        custRes

      ] = await Promise.all([

        deliveryApi.search(),

        deliveryRouteApi.getAll(),

        vehicleApi.getAll(),

        deliveryApi.getSummary(),

        api.get('/warehouses').catch(() => ({ data: { data: [] } })),

        api.get('/customers').catch(() => ({ data: { data: [] } }))

      ]);



      const fetchedDeliveries = delivRes.data?.data?.content || delivRes.data?.data || delivRes.data?.content || delivRes.data || [];

      const sortedDeliveries = [...(Array.isArray(fetchedDeliveries) ? fetchedDeliveries : [])].sort((a, b) => {

        const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();

        const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();

        if (timeB && timeA && timeB !== timeA) return timeB - timeA;

        if (timeB && !timeA) return 1;

        if (!timeB && timeA) return -1;

        return Number(b.id || 0) - Number(a.id || 0);

      });

      setDeliveries(sortedDeliveries);



      const rawRoutes = routesRes.data?.data || routesRes.data || [];

      const normalizedRoutes = (Array.isArray(rawRoutes) ? rawRoutes : []).map((r) => ({

        id: r.id,

        routeCode: r.routeCode || '',

        routeName: r.routeName || r.name || '',

        name: r.routeName || r.name || '',

        description: r.description || '',

        area: r.area || '',

        deliveryDays: r.deliveryDays || '',

        startLocation: r.startLocation || '',

        endLocation: r.endLocation || '',

        assignedStaffId: r.assignedStaffId ? String(r.assignedStaffId) : '',

        assignedStaffName: r.assignedStaffName || '',

        salesmanId: r.assignedStaffId ? String(r.assignedStaffId) : '',

        salesmanName: r.assignedStaffName || '',

        customerCount: r.customerCount != null ? r.customerCount : ((r.customerIds || []).length),

        customerIds: (r.customerIds || []).map(String),

        createdAt: r.createdAt || '',

        isActive:r.isActive ?? true,

        status: r.status || (r.isActive ?? true ? 'ACTIVE' : 'INACTIVE'),

      })).sort((a, b) => {

        const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();

        const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();

        if (timeB && timeA && timeB !== timeA) return timeB - timeA;

        if (timeB && !timeA) return 1;

        if (!timeB && timeA) return -1;

        return Number(b.id || 0) - Number(a.id || 0);

      });

      setRoutes(normalizedRoutes);



      const fetchedVehicles = vehRes.data?.data || vehRes.data || [];

      const sortedVehicles = [...fetchedVehicles].sort((a, b) => {

        const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();

        const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();

        if (timeB && timeA && timeB !== timeA) return timeB - timeA;

        if (timeB && !timeA) return 1;

        if (!timeB && timeA) return -1;

        return Number(b.id || 0) - Number(a.id || 0);

      });

      setVehicles(sortedVehicles);

      setSummary(sumRes.data?.data || null);



      const wList = whRes.data?.data || whRes.data || [];

      setWarehouses(Array.isArray(wList) ? wList : []);



      const cList = custRes.data?.data || custRes.data || [];

      setCustomers(Array.isArray(cList) ? cList : []);

    } catch (err) {

      console.error('Error fetching delivery data:', err);

      showToast('Failed to load delivery data', 'error');

    } finally {

      await staffRequest;setLoading(false);

    }

  }, [loadStaff]);



  useEffect(() => {

    fetchData();

  }, [fetchData]);



  useDataSync(fetchData, ['erp:data_changed', 'erp:delivery_updated']);



  // Fetch pending invoices when opening Create Trip Modal

  const loadPendingInvoices = async () => {
    try {
      const res = await deliveryApi.getPendingInvoices({ skipCache: true, skipDedupe: true });
      const list = res.data?.data || res.data || [];
      setPendingInvoices(list);
      if (list.length > 0) {
        const settled = await Promise.allSettled(
          list.map(inv => salesApi.getById(inv.publicId || inv.id))
        );
        const byId = new Map();
        list.forEach((inv, idx) => {
          const item = settled[idx];
          if (item?.status === 'fulfilled') {
            const detail = item.value?.data?.data || item.value?.data;
            if (detail) byId.set(String(inv.id), detail);
          }
        });
        if (byId.size > 0) {
          setPendingInvoices(prev =>
            prev.map(inv => (byId.has(String(inv.id)) ? { ...inv, ...byId.get(String(inv.id)) } : inv))
          );
        }
      }
    } catch (err) {
      console.error('Failed to load pending invoices:', err);
      showToast('Could not load invoices for delivery', 'error');
    }
  };



  const handleOpenCreateTrip = (deliveryType = 'DELIVERY') => {

    loadPendingInvoices();

    setEditingTripInvoices([]);

    setNewTripForm({

      id: null,

      deliveryNumber: '',

      status: 'DRAFT',

      deliveryType: deliveryType === 'PICKUP' ? 'PICKUP' : 'DELIVERY',

      pickupName: '', pickupNic: '', pickupVehicleNumber: '',

      warehouseId: '',

      routeId: '',

      vehicleId: '',

      driverId: '',

      assistantStaffId: '',

      plannedDeparture: '',

      plannedArrival: '',

      selectedInvoiceIds: [],

      specialInvoiceIds: [],

      rejectedReturnIds: [],

      startOdometer: '',

      notes: '',

    });

    setShowCreateTripModal(true);

  };

  const isEditableTrip = (record) => (
    ['DRAFT', 'SCHEDULED', 'RESCHEDULED'].includes(record?.status) ||
    (record?.deliveryType === 'PICKUP' && record?.status === 'DELIVERED')
  );

  const handleOpenEditTrip = async (row) => {
    if (!row?.id || tripBusy) return;
    if (!isEditableTrip(row)) {
      showToast('Only draft, scheduled, rescheduled, or pickup delivery trips can be edited.', 'warning');
      return;
    }
    setTripBusy(true);
    try {
      loadPendingInvoices();
      const response = await deliveryApi.getById(row.id);
      const trip = response.data?.data || response.data || row;
      if (!isEditableTrip(trip)) {
        showToast('Only draft, scheduled, rescheduled, or pickup delivery trips can be edited.', 'warning');
        return;
      }
      const tripInvoices = Array.isArray(trip.invoices) ? trip.invoices : [];
      const tripSpecialIds = (trip.specialInvoiceIds || []).map(String);
      const allTripInvIds = tripInvoices.length
        ? tripInvoices.map(inv => inv.id)
        : (trip.invoiceIds || []);
      const routeOnlyInvIds = trip.deliveryType === 'PICKUP'
        ? allTripInvIds
        : allTripInvIds.filter(id => !tripSpecialIds.includes(String(id)));
      setEditingTripInvoices(tripInvoices);
      setShowManifestModal(false);
      setSelectedTrip(null);
      setNewTripForm({
        id: trip.id,
        deliveryNumber: trip.deliveryNumber || '',
        status: trip.status || 'DRAFT',
        deliveryType: trip.deliveryType === 'PICKUP' ? 'PICKUP' : 'DELIVERY',
        pickupName: trip.pickupName || '',
        pickupNic: trip.pickupNic || '',
        pickupVehicleNumber: trip.pickupVehicleNumber || (trip.deliveryType === 'PICKUP' ? trip.vehicleNumber || '' : ''),
        warehouseId: trip.warehouseId || '',
        routeId: trip.routeId || '',
        vehicleId: trip.vehicleId || '',
        driverId: trip.driverId || '',
        assistantStaffId: trip.assistantStaffId || '',
        plannedDeparture: normalizeScheduleDateTime(trip.plannedDeparture) || (trip.rescheduledDate ? `${trip.rescheduledDate}T00:00` : trip.scheduledDate ? `${trip.scheduledDate}T00:00` : ''),
        plannedArrival: normalizeScheduleDateTime(trip.plannedArrival),
        selectedInvoiceIds: routeOnlyInvIds,
        specialInvoiceIds: trip.specialInvoiceIds || [],
        rejectedReturnIds: (trip.rejectedReturns || []).map(ret => ret.id),
        startOdometer: trip.startOdometer ?? '',
        notes: trip.notes || '',
      });
      setShowCreateTripModal(true);
    } catch (error) {
      showToast(error.response?.data?.message || error.message || 'Could not load delivery for editing', 'error');
    } finally {
      setTripBusy(false);
    }
  };



  // Submit Create or Update Delivery Trip

  const handleCreateDeliveryTrip = async (e, options = {}) => {

    if (e && e.preventDefault) e.preventDefault();

    const isEdit = Boolean(newTripForm.id);

    const isDraft = Boolean(options?.isDraft);

    const pickup = newTripForm.deliveryType === 'PICKUP';

    if (pickup && !isDraft) {

      const errors = pickupErrors(newTripForm);

      if (Object.keys(errors).length) {showToast(Object.values(errors)[0], 'error');return;}

    }



    if (isDraft) {

      const hasAny = Boolean(

        newTripForm.pickupName?.trim() ||

        newTripForm.pickupNic?.trim() ||

        newTripForm.pickupVehicleNumber?.trim() ||

        newTripForm.warehouseId ||

        newTripForm.routeId ||

        newTripForm.vehicleId ||

        newTripForm.driverId ||

        newTripForm.assistantStaffId ||

        newTripForm.plannedDeparture ||

        newTripForm.plannedArrival ||

        newTripForm.scheduledDate ||

        (newTripForm.notes && newTripForm.notes.trim()) ||

        newTripForm.startOdometer ||

        (newTripForm.selectedInvoiceIds && newTripForm.selectedInvoiceIds.length > 0) ||

        (newTripForm.specialInvoiceIds && newTripForm.specialInvoiceIds.length > 0) ||

        (newTripForm.rejectedReturnIds && newTripForm.rejectedReturnIds.length > 0)

      );

      if (!hasAny) {

        showToast('Please fill at least one field to save a delivery draft', 'warning');

        return;

      }

    } else if (!pickup) {

      if (!newTripForm.driverId || !newTripForm.assistantStaffId) {

        showToast('Please assign two staff members (Driver and Assistant)', 'error');

        return;

      }

      if (String(newTripForm.driverId) === String(newTripForm.assistantStaffId)) {

        showToast('Primary driver and assistant must be two different staff members', 'error');

        return;

      }

      const precheckInvoiceCount = Array.from(new Set([
        ...(newTripForm.selectedInvoiceIds || []).map(Number),
        ...(options?.specialInvoiceIds || newTripForm.specialInvoiceIds || []).map(Number),
      ])).filter(n => n > 0).length;

      if (precheckInvoiceCount === 0) {

        showToast('Please select at least one sales invoice to load for delivery', 'error');

        return;

      }

    }



    if(tripBusy)return;

    setTripBusy(true);

    try {

      const mergedSpecialIds = pickup
        ? []
        : Array.from(new Set((options?.specialInvoiceIds || newTripForm.specialInvoiceIds || []).map(Number))).filter(n => n > 0);

      const mergedInvoiceIds = Array.from(new Set([
        ...(newTripForm.selectedInvoiceIds || []).map(Number),
        ...mergedSpecialIds,
      ])).filter(n => n > 0);

      const payload = {

        deliveryType: pickup ? 'PICKUP' : 'DELIVERY',

        pickupName: pickup ? String(newTripForm.pickupName || '').trim() : null,

        pickupNic: pickup ? String(newTripForm.pickupNic || '').trim().toUpperCase() : null,

        pickupVehicleNumber: pickup ? String(newTripForm.pickupVehicleNumber || '').trim().toUpperCase() : null,

        warehouseId: !pickup && newTripForm.warehouseId ? Number(newTripForm.warehouseId) : null,

        routeId: !pickup && newTripForm.routeId ? Number(newTripForm.routeId) : null,

        vehicleId: !pickup && newTripForm.vehicleId ? Number(newTripForm.vehicleId) : null,

        driverId: !pickup && newTripForm.driverId ? Number(newTripForm.driverId) : null,

        assistantStaffId: !pickup && newTripForm.assistantStaffId ? Number(newTripForm.assistantStaffId) : null,

        plannedDeparture: pickup ? null : (normalizeScheduleDateTime(newTripForm.plannedDeparture) ? `${normalizeScheduleDateTime(newTripForm.plannedDeparture)}:00` : null),

        plannedArrival: pickup ? null : (normalizeScheduleDateTime(newTripForm.plannedArrival) ? `${normalizeScheduleDateTime(newTripForm.plannedArrival)}:00` : null),

        scheduledDate: pickup ? null : (normalizeScheduleDateTime(newTripForm.plannedDeparture)?.slice(0, 10) || newTripForm.scheduledDate || null),

        invoiceIds: mergedInvoiceIds,
        rejectedReturnIds: pickup ? [] : (newTripForm.rejectedReturnIds || []).map(Number),

        specialInvoiceIds: mergedSpecialIds,

        startOdometer: !pickup && newTripForm.startOdometer ? Number(newTripForm.startOdometer) : null,

        notes: newTripForm.notes,

        isDraft,

      };



      const res = isEdit
        ? await deliveryApi.update(newTripForm.id, payload)
        : await deliveryApi.create(payload);

      const savedTrip = res.data?.data || res.data;

      if (savedTrip && savedTrip.id) {

        setDeliveries((prev) =>
          isEdit
            ? prev.map((d) => (d.id === savedTrip.id ? savedTrip : d))
            : [savedTrip, ...prev.filter((d) => d.id !== savedTrip.id)]
        );

      }

      setEditingTripInvoices([]);

      showToast(
        isDraft
          ? 'Delivery draft saved successfully!'
          : pickup
            ? 'Pickup confirmed. Selected invoices marked as collected.'
            : isEdit
              ? 'Delivery trip updated successfully!'
              : 'Delivery trip created & invoices loaded successfully!',
        'success'
      );

      setShowCreateTripModal(false);

      fetchData();

    } catch (err) {

      console.error('Error saving delivery trip:', err);

      const msg = err.response?.data?.message || err.message || (isEdit ? 'Failed to update trip' : 'Failed to create trip');

      showToast(msg, 'error');

    } finally {setTripBusy(false);}

  };



  // Dispatch Action ("When it goes")

  const handleOpenDispatch = (trip) => {
    if (!isPlannedDeparturePassed(trip)) {
      showToast(
        `Cannot dispatch ${trip.deliveryNumber} until planned departure (${formatDateTimeStr(tripPlannedStart(trip))}) has passed.`,
        'warning'
      );
      return;
    }

    setSelectedTrip(trip);

    setDispatchForm({

      departureTime: normalizeScheduleDateTime(trip.plannedDeparture) || currentBusinessDateTime(),

      plannedArrival: normalizeScheduleDateTime(trip.plannedArrival),

      notes: trip.notes || '',

    });

    setShowDispatchModal(true);

  };



  const handleConfirmDispatch = async () => {

    if (!selectedTrip) return;

    if (!isPlannedDeparturePassed(selectedTrip)) {

      showToast(
        `Cannot dispatch ${selectedTrip.deliveryNumber} until planned departure (${formatDateTimeStr(tripPlannedStart(selectedTrip))}) has passed.`,
        'warning'
      );

      return;

    }

    const departureTime = normalizeScheduleDateTime(dispatchForm.departureTime);
    const plannedArrival = normalizeScheduleDateTime(dispatchForm.plannedArrival);
    if (!departureTime) {

      showToast('Please enter the departure time', 'error');

      return;

    }

    if (tripBusy) return;

    setTripBusy(true);

    try {

      const response = await deliveryApi.dispatch(selectedTrip.id, {

        departureTime: `${departureTime}:00`,

        plannedArrival: plannedArrival ? `${plannedArrival}:00` : null,

        notes: dispatchForm.notes || null,

      });

      showToast(`Trip ${selectedTrip.deliveryNumber} dispatched on route!`, 'success');

      setSelectedTrip(response.data?.data || response.data);

      setShowDispatchModal(false);

      fetchData();

    } catch (err) {

      showToast(err.response?.data?.message || 'Dispatch failed', 'error');

    } finally {

      setTripBusy(false);

    }

  };



  // Reschedule Action ("If they didn't go, ask reason and reschedule")

  const handleOpenReschedule = (trip) => {
    const nowBiz = currentBusinessDateTime();
    const existingDep = tripPlannedStart(trip);
    const existingArr = normalizeScheduleDateTime(trip.plannedArrival);
    const initialDep = existingDep && existingDep >= nowBiz ? existingDep : '';
    const initialArr = initialDep && existingArr && existingArr > initialDep ? existingArr : '';

    setSelectedTrip(trip);

    setRescheduleForm({
      newScheduledDate: initialDep ? initialDep.slice(0, 10) : '',
      newPlannedDeparture: initialDep,
      newPlannedArrival: initialArr,
      reason: '',
    });

    setShowRescheduleModal(true);

  };



  const handleConfirmReschedule = async () => {

    if (!selectedTrip) return;

    const nowBiz = currentBusinessDateTime();
    const normDep = normalizeScheduleDateTime(
      rescheduleForm.newPlannedDeparture || (rescheduleForm.newScheduledDate ? `${rescheduleForm.newScheduledDate}T00:00` : '')
    );
    const normArr = normalizeScheduleDateTime(rescheduleForm.newPlannedArrival);

    if (!normDep) {

      showToast('Please select a new planned departure date and time', 'error');

      return;

    }

    if (normDep < nowBiz) {

      showToast('Planned departure cannot be in the past', 'error');

      return;

    }

    if (normArr && normArr <= normDep) {

      showToast('Planned arrival must be after planned departure', 'error');

      return;

    }

    if (!rescheduleForm.reason?.trim()) {

      showToast('Please enter a reason for rescheduling', 'error');

      return;

    }

    if (tripBusy) return;

    setTripBusy(true);

    try {

      const response = await deliveryApi.reschedule(selectedTrip.id, {

        newScheduledDate: normDep.slice(0, 10),

        newPlannedDeparture: `${normDep}:00`,

        newPlannedArrival: normArr ? `${normArr}:00` : null,

        reason: rescheduleForm.reason.trim(),

      });

      const updated = response.data?.data || response.data;

      showToast(`Trip ${selectedTrip.deliveryNumber} rescheduled to ${normDep.replace('T', ' ')}`, 'info');

      setSelectedTrip(previous => ({

        ...previous,

        ...(updated || {}),

        status: 'RESCHEDULED',

        scheduledDate: normDep.slice(0, 10),

        rescheduledDate: normDep.slice(0, 10),

        plannedDeparture: updated?.plannedDeparture || `${normDep}:00`,

        plannedArrival: updated?.plannedArrival ?? (normArr ? `${normArr}:00` : null),

        rescheduleReason: rescheduleForm.reason.trim(),

        notes: rescheduleForm.notes?.trim() || previous.notes,

        invoices: (previous.invoices || []).map(invoice => ({ ...invoice, deliveryStatus: 'RESCHEDULED' })),

      }));

      setShowRescheduleModal(false);

      fetchData();

    } catch (err) {

      showToast(err.response?.data?.message || 'Rescheduling failed', 'error');

    } finally {

      setTripBusy(false);

    }

  };



  // Complete Action ("When it returns & deliver")

  const handleOpenComplete = async (trip) => {

    if(tripBusy)return;setTripBusy(true);setCompletionError('');

    try {
      const response = await deliveryApi.getReconciliation(trip.id);
      setCompletionPreview(response.data?.data || response.data);
      setShowManifestModal(false);
      setDeliveryWorkflow('complete');
    }

    catch(error){showToast(error.response?.data?.message || error.message || 'Unable to load trip invoices.','error');}

    finally{setTripBusy(false);}

  };

  const handleConfirmComplete = async (payload) => {

    if(!completionPreview || tripBusy)return;setTripBusy(true);setCompletionError('');

    try{

      const response=await deliveryApi.complete(completionPreview.trip.id,payload);const updated=response.data?.data || response.data;

      setCompletionPreview(null);fetchData();

      window.dispatchEvent(new Event('erp:sales_updated'));window.dispatchEvent(new Event('erp:payments_updated'));

      const missedCount = updated.notDeliveredInvoiceNumbers?.length || 0;
      showToast(missedCount
        ? `Trip ${updated.deliveryNumber} completed. ${missedCount} ${missedCount === 1 ? 'invoice' : 'invoices'} returned to Pending.`
        : `Trip ${updated.deliveryNumber} delivered. Collections saved.`, 'success');

    }catch(error){setCompletionError(error.response?.data?.message || error.message || 'Unable to complete trip. No changes were saved.');}

    finally{setTripBusy(false);}

  };



  // Cancel Action

  const handleOpenCancel = (trip) => {

    setSelectedTrip(trip);

    setCancelForm({ cancellationReason: '' });

    setShowCancelModal(true);

  };



  const handleConfirmCancel = async () => {

    if (!selectedTrip) return;

    if (!cancelForm.cancellationReason.trim()) {

      showToast('Please provide a reason for cancelling this delivery', 'error');

      return;

    }

    if(tripBusy)return;

    setTripBusy(true);

    try {

      const response = await deliveryApi.cancel(selectedTrip.id, {

        cancellationReason: cancelForm.cancellationReason,

      });

      const updated = response.data?.data || response.data;

      showToast(`Trip ${selectedTrip.deliveryNumber} cancelled. Invoices restored to pending.`, 'info');

      setSelectedTrip(previous => ({
        ...previous,
        ...(updated || {}),
        status: 'CANCELLED',
        cancellationReason: updated?.cancellationReason || cancelForm.cancellationReason.trim(),
        cancellationDate: updated?.cancellationDate || `${currentBusinessDateTime()}:00`,
        invoices: updated?.invoices?.length ? updated.invoices : (previous.invoices || []),
      }));

      setShowCancelModal(false);

      fetchData();

    } catch (err) {

      showToast(err.response?.data?.message || 'Cancellation failed', 'error');

    } finally {setTripBusy(false);}

  };



  // -------------------------------------------------------------

  // Route / Group Management Actions (matching CustomersHub System)

  // -------------------------------------------------------------

  const isCustomerActive = (c) => Boolean(c?.isActive ?? c?.active ?? true);



  // Filtered Routes based on route search term

  const filteredRoutes = useMemo(() => {

    const q = routeSearchTerm.trim().toLowerCase();

    if (!q) return routes;

    return routes.filter((r) => {

      const assignedStaff = employees.find((s) => String(s.id) === String(r.assignedStaffId || r.salesmanId));

      const repName = (r.assignedStaffName || r.salesmanName || assignedStaff?.fullName || assignedStaff?.name || '').toLowerCase();

      const name = (r.routeName || r.name || '').toLowerCase();

      const code = (r.routeCode || '').toLowerCase();

      const desc = (r.description || '').toLowerCase();

      const area = (r.area || '').toLowerCase();

      const days = (r.deliveryDays || '').toLowerCase();

      return name.includes(q) || code.includes(q) || repName.includes(q) || desc.includes(q) || area.includes(q) || days.includes(q);

    });

  }, [routes, routeSearchTerm, employees]);



  // Assigned customers memo for Route View

  const assignedCustomerList = useMemo(() => {

    if (!selectedRoute && !isCreatingRoute) return [];

    const selectedSet = new Set((routeEditForm.selectedCustomerIds || []).map((id) => String(id)));

    let list = customers.filter((c) => selectedSet.has(String(c.id)));

    if (customerSearchInRoute.trim()) {

      const q = customerSearchInRoute.trim().toLowerCase();

      list = list.filter(

        (c) =>

          (c.name && c.name.toLowerCase().includes(q)) ||

          (c.code && c.code.toLowerCase().includes(q)) ||

          (c.customerCode && c.customerCode.toLowerCase().includes(q)) ||

          (c.phone && c.phone.toLowerCase().includes(q)) ||

          (c.contactPerson && c.contactPerson.toLowerCase().includes(q)) ||

          (c.address && c.address.toLowerCase().includes(q))

      );

    }

    return list;

  }, [customers, routeEditForm.selectedCustomerIds, customerSearchInRoute, selectedRoute, isCreatingRoute]);



  // Available customers for Assign Customer popup

  const availableCustomersToAssign = useMemo(() => {

    if (!showAssignCustomerModal) return [];

    const q = assignCustomerSearch.trim().toLowerCase();

    if (!q) return customers;

    return customers.filter(

      (c) =>

        (c.name && c.name.toLowerCase().includes(q)) ||

        (c.code && c.code.toLowerCase().includes(q)) ||

        (c.customerCode && c.customerCode.toLowerCase().includes(q)) ||

        (c.phone && c.phone.toLowerCase().includes(q)) ||

        (c.contactPerson && c.contactPerson.toLowerCase().includes(q)) ||

        (c.address && c.address.toLowerCase().includes(q))

    );

  }, [customers, assignCustomerSearch, showAssignCustomerModal]);



  const handleOpenRouteView = (route) => {

    setSelectedRoute(route);

    setIsCreatingRoute(false);

    setRouteEditForm({

      id: route.id,

      name: route.routeName || route.name || '',

      routeCode: route.routeCode || '',

      description: route.description || '',

      area: route.area || '',

      deliveryDays: route.deliveryDays || 'Monday, Wednesday, Friday',

      assignedStaffId: route.assignedStaffId ? String(route.assignedStaffId) : '',

      selectedCustomerIds: (route.customerIds || []).map(String),

    });

    setCustomerSearchInRoute('');

    setShowAssignCustomerModal(false);

    setAssignCustomerSearch('');

  };



  const handleOpenCreateRouteView = () => {

    setSelectedRoute(null);

    setIsCreatingRoute(true);

    setRouteEditForm({

      id: null,

      name: '',

      routeCode: '',

      description: '',

      area: '',

      deliveryDays: 'Monday, Wednesday, Friday',

      assignedStaffId: '',

      selectedCustomerIds: [],

    });

    setCustomerSearchInRoute('');

    setShowAssignCustomerModal(false);

    setAssignCustomerSearch('');

  };



  const handleCloseRouteView = () => {

    setSelectedRoute(null);

    setIsCreatingRoute(false);

    setCustomerSearchInRoute('');

    setShowAssignCustomerModal(false);

    setAssignCustomerSearch('');

  };



  const handleSaveRouteView = async (e, options = {}) => {

    if (e && e.preventDefault) e.preventDefault();

    if (!isCreatingRoute && !canEditDelivery) {

      showToast('Permission denied: Only authorized staff can edit existing delivery routes.', 'error');

      return;

    }

    const isDraft = Boolean(options?.isDraft);

    if (isDraft) {

      const hasAny = Boolean(

        routeEditForm.name.trim() ||

        (routeEditForm.routeCode && routeEditForm.routeCode.trim()) ||

        (routeEditForm.description && routeEditForm.description.trim()) ||

        (routeEditForm.area && routeEditForm.area.trim()) ||

        routeEditForm.assignedStaffId ||

        (routeEditForm.selectedCustomerIds && routeEditForm.selectedCustomerIds.length > 0)

      );

      if (!hasAny) {

        showToast('Please fill at least one field to save a route draft', 'warning');

        return;

      }

    } else {

      if (!routeEditForm.name.trim()) {

        showToast('Delivery route name is required', 'error');

        return;

      }

    }



    const assignedStaff = employees.find((em) => String(em.id) === String(routeEditForm.assignedStaffId));

    const staffName = assignedStaff?.fullName || assignedStaff?.name || '';

    const staffIdNum = routeEditForm.assignedStaffId ? Number(routeEditForm.assignedStaffId) : null;

    const customerIdsNum = (routeEditForm.selectedCustomerIds || []).map((id) => Number(id)).filter(Boolean);



    const routeNameVal = routeEditForm.name.trim() || (isDraft ? (routeEditForm.routeCode?.trim() ? `Draft Route ${routeEditForm.routeCode.trim()}` : 'Draft Route') : '');



    const payload = {

      routeName: routeNameVal,

      name: routeNameVal,

      routeCode: routeEditForm.routeCode ? routeEditForm.routeCode.trim() : undefined,

      description: routeEditForm.description ? routeEditForm.description.trim() : '',

      area: routeEditForm.area ? routeEditForm.area.trim() : '',

      deliveryDays: routeEditForm.deliveryDays ? routeEditForm.deliveryDays.trim() : (selectedRoute?.deliveryDays || ''),

      assignedStaffId: staffIdNum,

      customerIds: customerIdsNum,

      isDraft,

      status: isDraft ? 'DRAFT' : (selectedRoute?.status || 'ACTIVE'),

      isActive: !isDraft,

    };



    try {

      if (isCreatingRoute) {

        const res = await deliveryRouteApi.create(payload);

        const created = res.data?.data || res.data || res;

        const normalized = {

          id: created.id,

          name: created.routeName || created.name,

          routeName: created.routeName || created.name,

          routeCode: created.routeCode || '',

          description: created.description || '',

          area: created.area || routeEditForm.area,

          deliveryDays: created.deliveryDays || routeEditForm.deliveryDays,

          assignedStaffId: created.assignedStaffId ? String(created.assignedStaffId) : (staffIdNum ? String(staffIdNum) : ''),

          assignedStaffName: created.assignedStaffName || staffName,

          salesmanId: created.assignedStaffId ? String(created.assignedStaffId) : (staffIdNum ? String(staffIdNum) : ''),

          salesmanName: created.assignedStaffName || staffName,

          status: created.status || (isDraft ? 'DRAFT' : 'ACTIVE'),

          isActive: created.isActive ?? !isDraft,

          customerCount: created.customerCount != null ? created.customerCount : customerIdsNum.length,

          customerIds: (created.customerIds || customerIdsNum).map(String),

          createdAt: created.createdAt || new Date().toISOString(),

        };

        setRoutes((prev) => [...prev, normalized]);

        showToast(isDraft ? `Delivery route draft "${normalized.name}" saved successfully!` : `Delivery route "${normalized.name}" created successfully!`, 'success');

        handleCloseRouteView();

      } else if (selectedRoute) {

        const res = await deliveryRouteApi.update(selectedRoute.id, payload);

        const updated = res.data?.data || res.data || res;

        const normalized = {

          id: updated.id,

          name: updated.routeName || updated.name,

          routeName: updated.routeName || updated.name,

          routeCode: updated.routeCode || '',

          description: updated.description || '',

          area: updated.area || routeEditForm.area,

          deliveryDays: updated.deliveryDays || routeEditForm.deliveryDays,

          assignedStaffId: updated.assignedStaffId ? String(updated.assignedStaffId) : (staffIdNum ? String(staffIdNum) : ''),

          assignedStaffName: updated.assignedStaffName || staffName,

          salesmanId: updated.assignedStaffId ? String(updated.assignedStaffId) : (staffIdNum ? String(staffIdNum) : ''),

          salesmanName: updated.assignedStaffName || staffName,

          customerCount: updated.customerCount != null ? updated.customerCount : customerIdsNum.length,

          customerIds: (updated.customerIds || customerIdsNum).map(String),

          createdAt: selectedRoute.createdAt || new Date().toISOString(),

        };

        setRoutes((prev) => prev.map((r) => (r.id === selectedRoute.id ? normalized : r)));

        showToast(`Delivery route "${normalized.name}" updated successfully!`, 'success');

      }

      handleCloseRouteView();

      fetchData();

    } catch (err) {

      showToast('Error saving delivery route: ' + (err.response?.data?.message || err.message), 'error');

    }

  };



  const handleExportRoutesCSV = () => {

    if (routes.length === 0) {

      showToast('No delivery routes to export', 'error');

      return;

    }

    const headers = ['Route Name', 'Route Code', 'Assigned Staff', 'Area', 'Delivery Days', 'Total Customers', 'Description'];

    const rows = (filteredRoutes.length > 0 ? filteredRoutes : routes).map((r) => {

      const assignedStaff = employees.find((e) => String(e.id) === String(r.assignedStaffId || r.salesmanId));

      const staffName = r.assignedStaffName || assignedStaff?.fullName || assignedStaff?.name || 'Unassigned';

      const count = r.customerIds?.length || r.customerCount || 0;

      return [

        `"${(r.routeName || r.name || '').replace(/"/g, '""')}"`,

        `"${(r.routeCode || '').replace(/"/g, '""')}"`,

        `"${staffName.replace(/"/g, '""')}"`,

        `"${(r.area || '').replace(/"/g, '""')}"`,

        `"${(r.deliveryDays || '').replace(/"/g, '""')}"`,

        count,

        `"${(r.description || '').replace(/"/g, '""')}"`,

      ];

    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });

    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');

    link.href = url;

    link.setAttribute('download', `delivery_routes_${new Date().toISOString().slice(0, 10)}.csv`);

    document.body.appendChild(link);

    link.click();

    document.body.removeChild(link);

    showToast('Delivery routes exported to CSV', 'success');

  };



  // Compatibility aliases

  const handleOpenCreateRoute = () => handleOpenCreateRouteView();

  const handleOpenEditRoute = (r) => handleOpenRouteView(r);

  const handleSaveRoute = handleSaveRouteView;



  // Vehicle Management

  const handleOpenCreateVehicle = () => {

    setVehicleForm({

      id: null,

      vehicleNumber: '',

      model: '',

      vehicleType: '',

      capacityKg: '',

      assignedStaffId: '',

      notes: '',

    });

    setShowVehicleModal(true);

  };



  const handleSaveVehicle = async (e, draft = vehicleForm.status === 'DRAFT') => {

    e.preventDefault();

    if (!draft && (!String(vehicleForm.vehicleNumber || '').trim() || !String(vehicleForm.model || '').trim())) {

      showToast('Vehicle plate number and model are required', 'error');

      return;

    }

    if(!draft && !vehicleForm.vehicleType){showToast('Select a vehicle type.','error');return;}

    if(!draft && !vehicleForm.assignedStaffId){showToast('Select the staff member responsible for this vehicle.','error');return;}

    if(vehicleBusy)return;

    setVehicleBusy(true);

    try {

      const payload = {

        vehicleNumber: String(vehicleForm.vehicleNumber || '').trim().toUpperCase(),

        model: String(vehicleForm.model || '').trim(),

        vehicleType: vehicleForm.vehicleType,

        capacityKg: vehicleForm.capacityKg ? Number(vehicleForm.capacityKg) : null,

        assignedStaffId: vehicleForm.assignedStaffId ? Number(vehicleForm.assignedStaffId) : null,

        draft,

        notes: vehicleForm.notes,

      };

      let saved = null;

      if (vehicleForm.id) {

        const response = await vehicleApi.update(vehicleForm.id, payload);

        saved = response.data?.data || response.data;

        showToast('Vehicle updated successfully', 'success');

      } else {

        const response = await vehicleApi.create(payload);

        saved = response.data?.data || response.data;

        showToast('Vehicle added successfully', 'success');

      }

      setShowVehicleModal(false);

      if (saved && saved.id) {

        setVehicles(prev => [saved, ...prev.filter(v => v.id !== saved.id)]);

      }

      fetchData();

    } catch (err) {

      showToast(err.response?.data?.message || 'Failed to save vehicle', 'error');

    } finally {setVehicleBusy(false);}

  };



  const handleOpenVehicleStatusChange = (vehicle) => {

    if (vehicle.status === 'DRAFT' || vehicle.deliveryInTransit) return;

    const current = vehicle.status || 'AVAILABLE';

    const targets = vehicle.deliveryAssigned
      ? [current === 'IN_GARAGE' ? 'AVAILABLE' : 'IN_GARAGE']
      : ['AVAILABLE', 'IN_SERVICE', 'IN_GARAGE'].filter(status => status !== current || status === 'IN_SERVICE');
    const defaultTarget = targets[0];

    setVehicleStatusTransition({

      type: 'Vehicle',

      number: vehicle.vehicleNumber || `Vehicle draft #${vehicle.id}`,

      current,

      target: defaultTarget,
      targets,

      vehicle,
      serviceEndsAt: current === 'IN_SERVICE' ? normalizeScheduleDateTime(vehicle.serviceEndsAt) : '',

    });

    setVehicleStatusReason('');

  };



  const handleConfirmVehicleStatusChange = async () => {

    if (!vehicleStatusTransition || vehicleStatusBusy || !vehicleStatusReason.trim()) return;
    const serviceEnd = normalizeScheduleDateTime(vehicleStatusTransition.serviceEndsAt);
    if (vehicleStatusTransition.target === 'IN_SERVICE' && (!serviceEnd || serviceEnd <= currentBusinessDateTime())) return;

    setVehicleStatusBusy(true);

    try {

      const vehicleId = vehicleStatusTransition.vehicle.id;

      const newStatus = vehicleStatusTransition.target;

      const response = await vehicleApi.changeStatus(
        vehicleId, newStatus, vehicleStatusReason.trim(),
        newStatus === 'IN_SERVICE' ? `${serviceEnd}:00` : null
      );

      const updated = response.data?.data || response.data;

      setVehicles(prev => {

        const existing = prev.find(v => v.id === vehicleId) || {};

        const merged = { ...existing, status: newStatus, ...updated };

        return [merged, ...prev.filter(v => v.id !== vehicleId)];

      });

      if (viewingVehicle && viewingVehicle.id === vehicleId) {

        setViewingVehicle(prev => ({ ...prev, status: newStatus, ...updated }));

      }

      showToast('Vehicle status updated successfully', 'success');

      setVehicleStatusTransition(null);

    } catch (err) {

      showToast(err.response?.data?.message || err.message || 'Failed to update vehicle status', 'error');

    } finally {

      setVehicleStatusBusy(false);

    }

  };



  // Filtered deliveries list

  const filteredDeliveries = useMemo(() => {

    return deliveries.filter((d) => {

      const matchSearch =

        !searchTerm ||

        d.deliveryNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||

        d.vehicleNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||

        d.pickupName?.toLowerCase().includes(searchTerm.toLowerCase()) ||

        (d.deliveryType==='PICKUP' && 'pickup'.includes(searchTerm.toLowerCase())) ||

        d.driverName?.toLowerCase().includes(searchTerm.toLowerCase()) ||

        d.assistantStaffName?.toLowerCase().includes(searchTerm.toLowerCase()) ||

        d.routeName?.toLowerCase().includes(searchTerm.toLowerCase());



      const isCompletedPickup = d.deliveryType === 'PICKUP' && d.status === 'DELIVERED';
      const matchStatus = statusFilter === 'ALL'
        || (statusFilter === 'PICKUP'
          ? isCompletedPickup
          : statusFilter === 'DELIVERED'
            ? (d.status === 'DELIVERED' && d.deliveryType !== 'PICKUP')
            : d.status === statusFilter);



      return matchSearch && matchStatus && matchesDateRange(d.scheduledDate || d.createdAt,deliveryFrom,deliveryTo);

    }).sort((a, b) => {

      const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();

      const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();

      if (timeB && timeA && timeB !== timeA) return timeB - timeA;

      if (timeB && !timeA) return 1;

      if (!timeB && timeA) return -1;

      return Number(b.id || 0) - Number(a.id || 0);

    });

  }, [deliveries, searchTerm, statusFilter,deliveryFrom,deliveryTo]);



  // Helpers

  const formatDuration = (mins) => {

    if (!mins && mins !== 0) return '—';

    const h = Math.floor(mins / 60);

    const m = mins % 60;

    if (h === 0) return `${m}m`;

    return `${h}h ${m}m`;

  };



  const formatDateTimeStr = (isoStr) => {
    if (!isoStr) return '—';
    const raw = String(isoStr).trim();
    const datePart = raw.slice(0, 10);
    try {
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return raw.replace('T', ' ').slice(0, 16);
      const timePart = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return /^\d{4}-\d{2}-\d{2}/.test(datePart) ? `${datePart} · ${timePart}` : timePart;
    } catch {
      return raw.replace('T', ' ').slice(0, 16);
    }
  };



  const [viewingDeliveryInvoice,setViewingDeliveryInvoice]=useState(null);

  const viewDeliveryInvoice=async row=>{

    try{const res=await salesApi.getById(row.publicId || row.id);setViewingDeliveryInvoice({...row,...(res.data?.data || res.data)});return;}catch{}

    if(Array.isArray(row.items)){setViewingDeliveryInvoice(row);return;}

    try{const response=await deliveryApi.getById(selectedTrip.id);const trip=response.data?.data || response.data;const invoice=(trip.invoices || []).find(item=>String(item.id)===String(row.id));if(!invoice)throw new Error('Invoice is no longer on this delivery');setViewingDeliveryInvoice(invoice);}catch(error){showToast(error.response?.data?.message || error.message || 'Could not load invoice products.','error');}

  };

  const invoiceProductColumns=[

    {label:'Product ID / Name',value:line=>`${line.productSku || line.productId} · ${line.productName}`},

    {label:'Qty',numeric:true,value:line=>line.quantity},

    {label:'Unit Price (LKR)',numeric:true,value:line=>Number(line.unitPrice || 0).toLocaleString(undefined,{minimumFractionDigits:2})},

    {label:'POS Discount',numeric:true,value:line=>`${Number(line.discountRate || 0)}% + LKR ${Number(line.discountAmount || 0).toFixed(2)}`},

    {label:'Line Net (LKR)',numeric:true,value:line=>Number(line.totalPrice ?? line.subtotal ?? 0).toLocaleString(undefined,{minimumFractionDigits:2})}

  ];

  const getRowTripPaid = (row, trip) => {
    if (row.deliveryStatus === 'NOT_DELIVERED') return 0;
    const allTripCollections = trip?.collections || [];
    const rowCollections = allTripCollections.filter(
      c => String(c.invoiceId) === String(row.id) && !['CREDIT', 'BILL_TO_BILL'].includes(String(c.method || '').toUpperCase())
    );
    if (rowCollections.length > 0) {
      return rowCollections.reduce((sum, c) => sum + Number(c.amount || 0), 0);
    }
    if (allTripCollections.length > 0 || ['DRAFT', 'SCHEDULED', 'RESCHEDULED', 'IN_TRANSIT'].includes(trip?.status)) {
      return 0;
    }
    if (row._actualPaidAmount != null) {
      return Number(row._actualPaidAmount);
    }
    if (trip?.deliveryType === 'PICKUP') {
      const carriedAdv = (row.carriedAdvances || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
      const appliedAdv = Number(row.advanceAppliedAmount || 0) || carriedAdv;
      return Math.max(0, Number(row.paidAmount || 0) - appliedAdv);
    }
    return 0;
  };

  const invoiceColumns = [

    {

      label: 'Invoice number',

      value: row => {

        const isSpecial = (selectedTrip?.specialInvoiceIds || []).map(String).includes(String(row.id));

        return isSpecial ? `${row.invoiceNumber} (Special)` : row.invoiceNumber;

      },

      render: row => {

        const isSpecial = (selectedTrip?.specialInvoiceIds || []).map(String).includes(String(row.id));

        return (

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>

            <button type="button" className="delivery-invoice-products-link" aria-label={`View products on invoice ${row.invoiceNumber}`} onClick={event=>{event.stopPropagation();viewDeliveryInvoice(row);}}>{row.invoiceNumber}</button>

            {isSpecial && (

              <StatusBadge status="URGENT" label="Urgent Invoice"/>

            )}

          </div>

        );

      }

    },

    { label: 'Customer', value: row => row.customerName },

    { label: 'Address', value: row => row.address || row.customerAddress || '—' },

    {
      label: 'Total to Pay (LKR)',
      numeric: true,
      value: row => {
        const prevOut = Number(row.previousOutstandingBalance || 0) || (row.carriedOutstandings || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
        const carriedAdv = (row.carriedAdvances || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
        const prevAdv = Number(row.previousAdvanceBalance || 0) || carriedAdv || Number(row.advanceAppliedAmount || 0);
        const netVal = Number(invoiceTotal(row) || 0);
        const total = Math.max(0, netVal + prevOut - prevAdv);
        return total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      },
      render: row => {
        const prevOut = Number(row.previousOutstandingBalance || 0) || (row.carriedOutstandings || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
        const carriedAdv = (row.carriedAdvances || []).reduce((s, e) => s + Number(e?.amount ?? e?.currentRemaining ?? 0), 0);
        const prevAdv = Number(row.previousAdvanceBalance || 0) || carriedAdv || Number(row.advanceAppliedAmount || 0);
        const netVal = Number(invoiceTotal(row) || 0);
        const total = Math.max(0, netVal + prevOut - prevAdv);
        const fmt = v => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return (
          <>
            <div>{fmt(total)}</div>
            {prevOut > 0 && (
              <small style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: '#b45309' }}>
                + Outst: LKR {fmt(prevOut)}
              </small>
            )}
            {prevAdv > 0 && (
              <small style={{ display: 'block', fontSize: '11px', fontWeight: 500, color: '#15803d' }}>
                − Adv: LKR {fmt(prevAdv)}
              </small>
            )}
          </>
        );
      },
    },

    {
      label: 'Paid amount (LKR)',
      numeric: true,
      value: row => getRowTripPaid(row, selectedTrip).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    },

    {
      label: 'Status',
      render: row => {
        if (row.deliveryStatus === 'NOT_DELIVERED') {
          return <StatusBadge status="NOT_DELIVERED" label="Not Delivered" />;
        }
        const tripStatus = selectedTrip?.status;
        const effectiveStatus = selectedTrip?.deliveryType === 'PICKUP' && tripStatus === 'DELIVERED'
          ? 'DELIVERED'
          : ['DRAFT', 'SCHEDULED', 'RESCHEDULED', 'IN_TRANSIT', 'CANCELLED'].includes(tripStatus)
            ? tripStatus
            : (row.deliveryStatus || tripStatus);
        const label = selectedTrip?.deliveryType === 'PICKUP' && effectiveStatus === 'DELIVERED'
          ? 'Pickup'
          : effectiveStatus === 'DRAFT'
            ? 'DRAFT'
            : undefined;
        return <StatusBadge status={effectiveStatus} label={label} />;
      },
      value: row => {
        if (row.deliveryStatus === 'NOT_DELIVERED') return 'Not Delivered';
        const tripStatus = selectedTrip?.status;
        if (selectedTrip?.deliveryType === 'PICKUP' && tripStatus === 'DELIVERED') return 'Pickup';
        if (['DRAFT', 'SCHEDULED', 'RESCHEDULED', 'IN_TRANSIT', 'CANCELLED'].includes(tripStatus)) return tripStatus;
        return row.deliveryStatus || tripStatus || '—';
      },
    }

  ];

  const getTripTimingFields = trip => {
    const hasDeparted = ['IN_TRANSIT', 'DELIVERED'].includes(trip?.status) && Boolean(trip?.departureTime);
    const hasArrived = trip?.status === 'DELIVERED' && Boolean(trip?.returnTime);
    return {
      departureLabel: hasDeparted ? 'Departed date' : 'Planned departure',
      departureValue: hasDeparted
        ? formatDateTimeStr(trip.departureTime)
        : (trip?.plannedDeparture ? formatDateTimeStr(trip.plannedDeparture) : (trip?.rescheduledDate || trip?.scheduledDate)),
      arrivalLabel: hasArrived ? 'Arrived date' : 'Planned arrival',
      arrivalValue: hasArrived
        ? formatDateTimeStr(trip.returnTime)
        : formatDateTimeStr(trip?.plannedArrival),
    };
  };

  const printTrip = trip => {

    const escape = value => String(value ?? '—').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));

    const pickup = trip.deliveryType === 'PICKUP';
    const timing = getTripTimingFields(trip);
    const isCancelledTrip = trip.status === 'CANCELLED' || Boolean(trip.cancellationReason) || Boolean(trip.cancellationDate);

    const meta = pickup ? [

      ['Pickup number',trip.deliveryNumber], ['Method','Customer pickup'],

      ['Pickup person',trip.pickupName], ['NIC',trip.pickupNic], ['Vehicle',trip.vehicleNumber],

      ['Collected at',String(trip.pickupCollectedAt || '').replace('T',' ')],
      ...(isCancelledTrip ? [['Cancelled date', formatDateTimeStr(trip.cancellationDate)], ['Cancelled reason', trip.cancellationReason]] : []),
      ['Remarks',trip.notes],

    ] : [

      ['Delivery number',trip.deliveryNumber], ['Route',trip.routeName], ['Vehicle',trip.vehicleNumber],

      ['Driver',trip.driverName], ['Assistant',trip.assistantStaffName],
      [timing.departureLabel, timing.departureValue],
      [timing.arrivalLabel, timing.arrivalValue],
      ...(isCancelledTrip
        ? [['Cancelled date', formatDateTimeStr(trip.cancellationDate)], ['Cancelled reason', trip.cancellationReason]]
        : (trip.rescheduleReason ? [['Rescheduled reason', trip.rescheduleReason]] : [])),

      ['Remarks',trip.notes],

    ];

    printA4Report({title:pickup?'Pickup Receipt':'Delivery Manifest',metaItems:meta.map(([label,value])=>({label,value:escape(value)})),columns:invoiceColumns.map(column=>({header:column.label,accessor:row=>escape(column.value(row))})),data:trip.invoices || [],summaryItems:[{label:'Total (LKR)',value:Number(trip.totalAmount || 0).toLocaleString(undefined,{minimumFractionDigits:2})}]});

  };

  const printDeliveryInvoices = async trip => {

    const list = trip?.invoices || [];

    if (!list.length || printingInvoices) return;

    setPrintingInvoices(true);

    try {

      const detailed = await Promise.all(list.map(async inv => {

        try {

          const res = await salesApi.getById(inv.publicId || inv.id);

          const loaded = res?.data?.data || res?.data;

          return loaded && loaded.id ? { ...inv, ...loaded } : inv;

        } catch {

          return inv;

        }

      }));

      if (!printMultipleInvoicesDocument(detailed, `${trip.deliveryNumber || 'Delivery'} Invoices`)) {

        showToast('Unable to open invoice print. Please allow printing and try again.', 'error');

      }

    } finally {

      setPrintingInvoices(false);

    }

  };

  const loadTrip = async (row, print = false) => {
    try {
      const [response, reconResult, payResult] = await Promise.all([
        deliveryApi.getById(row.id),
        row.status === 'IN_TRANSIT'
          ? deliveryApi.getReconciliation(row.id).catch(() => null)
          : Promise.resolve(null),
        row.status && row.status !== 'DRAFT'
          ? paymentApi.search({ size: 200 }, { skipCache: true }).catch(() => null)
          : Promise.resolve(null),
      ]);
      const baseTrip = response.data?.data || response.data || row;
      const recon = reconResult?.data?.data || reconResult?.data || null;
      const payList = payResult?.data?.content || payResult?.data || [];
      const activePayments = (Array.isArray(payList) ? payList : []).filter(p => {
        const st = String(p.status || '').toUpperCase();
        return !['VOIDED', 'CANCELLED', 'CANCELED', 'DRAFT'].includes(st);
      });

      const baseInvoices = baseTrip.invoices || [];
      let detailedInvoices = baseInvoices;
      if (baseInvoices.length > 0) {
        const invSettled = await Promise.allSettled(
          baseInvoices.map(inv => salesApi.getById(inv.publicId || inv.id))
        );
        detailedInvoices = baseInvoices.map((inv, idx) => {
          const item = invSettled[idx];
          if (item?.status === 'fulfilled') {
            const detail = item.value?.data?.data || item.value?.data;
            if (detail) return { ...inv, ...detail };
          }
          return inv;
        });
      }

      const paidByInvoiceNum = new Map();
      const tripPayments = [];
      activePayments.forEach(p => {
        const invNum = String(p.invoiceNumber || p.invoiceNo || '').trim().toUpperCase();
        if (invNum) {
          paidByInvoiceNum.set(invNum, (paidByInvoiceNum.get(invNum) || 0) + Number(p.amount || 0));
        }
        const matchesTrip = (p.deliveryId != null && String(p.deliveryId) === String(baseTrip.id))
          || (baseTrip.deliveryNumber && p.deliveryNumber && String(p.deliveryNumber).toUpperCase() === String(baseTrip.deliveryNumber).toUpperCase());
        if (matchesTrip) {
          tripPayments.push(p);
        }
      });
      const tripPaymentsTotal = tripPayments.length > 0
        ? tripPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
        : null;
      const enrichedBaseInvoices = detailedInvoices.map(inv => {
        if (baseTrip.status !== 'DELIVERED') return inv;
        const key = String(inv.invoiceNumber || '').trim().toUpperCase();
        const carriedMap = new Map();
        (inv.carriedOutstandings || []).forEach(e => {
          const cNum = String(e.documentNumber || e.sourceInvoiceNumber || e.invoiceNumber || '').trim().toUpperCase();
          if (cNum) carriedMap.set(cNum, (carriedMap.get(cNum) || 0) + Number(e.amount ?? e.currentRemaining ?? 0));
        });
        if (tripPayments.length > 0) {
          const matchingTripAmt = tripPayments
            .filter(p => {
              const pInv = String(p.invoiceNumber || p.invoiceNo || '').trim().toUpperCase();
              return pInv === key || carriedMap.has(pInv);
            })
            .reduce((s, p) => s + Number(p.amount || 0), 0);
          if (matchingTripAmt > 0) {
            return { ...inv, _actualPaidAmount: matchingTripAmt };
          }
        }
        return inv;
      });
      const trip = {
        ...baseTrip,
        invoices: enrichedBaseInvoices,
        ...(tripPaymentsTotal != null ? { _tripPaymentsTotal: tripPaymentsTotal } : {}),
        ...(recon?.collections ? { collections: recon.collections } : {}),
      };
      if (print) {
        printTrip(trip);
        return;
      }
      setShowLoadingSheetModal(false);
      setSelectedTrip(trip);
      setShowManifestModal(true);

      const missingNums = (trip.notDeliveredInvoiceNumbers || []).filter(
        num => num && !(trip.invoices || []).some(inv => String(inv.invoiceNumber || '').toUpperCase() === String(num).toUpperCase())
      );
      if (missingNums.length > 0) {
        const settled = await Promise.allSettled(
          missingNums.map(num => salesApi.search({ q: num, size: 5 }))
        );
        const resolved = [];
        missingNums.forEach((num, idx) => {
          const item = settled[idx];
          if (item?.status === 'fulfilled') {
            const list = item.value?.data?.content || item.value?.data?.data || item.value?.data || [];
            const match = (Array.isArray(list) ? list : []).find(
              inv => String(inv.invoiceNumber || '').toUpperCase() === String(num).toUpperCase()
            );
            if (match) resolved.push({ ...match, deliveryStatus: 'NOT_DELIVERED' });
          }
        });
        if (resolved.length > 0) {
          setSelectedTrip(prev => (prev && prev.id === trip.id ? { ...prev, notDeliveredInvoices: resolved } : prev));
        }
      }
    } catch (error) {
      showToast(error.message || 'Could not load delivery', 'error');
    }
  };

  const renderResetFilterButton = (ariaLabel, onReset) => (
    <button
      type="button"
      className="erp-button delivery-filter-reset"
      aria-label={ariaLabel}
      title="Reset all filters to default"
      onClick={onReset}
    >
      <X size={13} /> Reset
    </button>
  );

  if(showVehicleModal)return <div className="delivery-theme purchasing-no-shadows erp-page" data-focused="true" style={{display:'flex',flex:1,minHeight:0,minWidth:0,height:'100%',boxSizing:'border-box',overflow:'hidden'}}><DeliveryVehicleWorkspace employees={employees} staffLoading={staffLoading} staffError={staffError} onRetryStaff={loadStaff} form={vehicleForm} setForm={setVehicleForm} busy={vehicleBusy} onClose={()=>setShowVehicleModal(false)} onSave={handleSaveVehicle}/></div>;

  if(showCreateTripModal)return <div className="delivery-theme purchasing-no-shadows erp-page" data-focused="true" style={{display:'flex',flex:1,minHeight:0,minWidth:0,height:'100%',boxSizing:'border-box',overflow:'hidden'}}><DeliveryWorkspace form={newTripForm} setForm={setNewTripForm} warehouses={warehouses} routes={routes} vehicles={vehicles} employees={employees} customers={customers} invoices={workspaceInvoices} deliveries={deliveries} busy={tripBusy} onClose={()=>{setShowCreateTripModal(false);setEditingTripInvoices([]);}} onSave={handleCreateDeliveryTrip}/></div>;



  const isRouteFocus = currentTab === 'routes' && isRouteWorkspaceOpen;
  const isWorkflowFocus = currentTab === 'deliveries' && Boolean(deliveryWorkflow);
  const isDocumentFocused = isRouteFocus || isWorkflowFocus;



  return (

    <div className={`delivery-theme ${currentTab==='routes'?'':'inventory-theme '}purchasing-no-shadows erp-page ${isRouteFocus ? 'delivery-route-focus' : ''} ${isWorkflowFocus ? 'delivery-workflow-focus' : ''}`} data-focused={isDocumentFocused}

      style={{

        padding: isDocumentFocused ? 'var(--erp-page-padding)' : '24px 32px',

        flex: 1,

        height: '100%',

        maxHeight: '100%',

        minHeight: 0,

        width: '100%',

        maxWidth: '100%',

        boxSizing: 'border-box',

        backgroundColor: '#f8fafc',

        fontFamily: "var(--font-sans, 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif)",

        display: 'flex',

        flexDirection: 'column',

        overflow: 'hidden',

      }}

    >

      {/* Page Header (Fixed / Sticky to Desktop Screen - Matching CustomersHub) */}

      {!isDocumentFocused && (

        <div className="erp-page-header"

          style={{

            display: 'flex',

            justifyContent: 'space-between',

            flexShrink: 0,

          }}

        >

          <div>

            <h1 className="erp-page-title"



            >

              Delivery Management

            </h1>

            <p className="erp-page-description">

              Dispatch warehouse orders, assign delivery staff and vehicles, plan delivery routes, and track vehicle trips.

            </p>

          </div>



          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>

            {(

              <button aria-disabled={!canPerformAction(user,'delivery','create') || undefined} className={`erp-button erp-button-primary${!canPerformAction(user,'delivery','create') ? ' erp-action-restricted' : ''}`}

                type="button"

                onClick={() => guardAction(canPerformAction(user,'delivery','create'), { action: 'create a new delivery trip', moduleName: 'Delivery', permission: 'DELIVERY_CREATE' }, handleOpenCreateTrip)}

                style={{

                  padding: '9px 18px',

                  display: 'inline-flex',

                  alignItems: 'center',

                  gap: '8px',

                  cursor: 'pointer',

                }}

              >

                <Plus size={17} /> New Delivery

              </button>

            )}



            {<button type="button" className={`erp-button erp-button-primary${!canPerformAction(user,'delivery','create') ? ' erp-action-restricted' : ''}`} aria-disabled={!canPerformAction(user,'delivery','create') || undefined} onClick={()=>guardAction(canPerformAction(user,'delivery','create'), { action: 'create a pickup delivery', moduleName: 'Delivery', permission: 'DELIVERY_CREATE' }, () => handleOpenCreateTrip('PICKUP'))}><CheckCircle2 size={17}/> Pickup</button>}          </div>

        </div>

      )}



      {/* Subtabs Bar (Underline Style matching CustomersHub - Fixed / Sticky) */}

      {!isDocumentFocused && (

        <ErpTabs module="delivery"

          style={{

            display: 'flex',

            alignItems: 'center',

            borderBottom: '1px solid #e2e8f0',

            flexShrink: 0,

          }}

        >

          <ErpTab tabId="deliveries" data-active={currentTab === 'deliveries'} aria-pressed={currentTab === 'deliveries'}

            type="button"

            onClick={() => setCurrentTab('deliveries')}



          >

            <Truck size={16} /> Delivery Trips

          </ErpTab>



          <ErpTab tabId="routes" data-active={currentTab === 'routes'} aria-pressed={currentTab === 'routes'}

            type="button"

            onClick={() => setCurrentTab('routes')}



          >

            <Navigation size={16} /> Delivery Routes

          </ErpTab>



          <ErpTab tabId="vehicles" data-active={currentTab === 'vehicles'} aria-pressed={currentTab === 'vehicles'}

            type="button"

            onClick={() => setCurrentTab('vehicles')}



          >

            <Gauge size={16} /> Vehicles

          </ErpTab>



        </ErpTabs>

      )}



      {!canViewCurrentTab && (
        <NoPermissionState pageName={DELIVERY_TAB_LABELS[currentTab] || 'Delivery'} />
      )}

      {canViewCurrentTab && currentTab==='deliveries' && (() => {
        if (deliveryWorkflow === 'complete' && completionPreview) {
          return (
            <DeliveryCompletionWorkspace
              key={completionPreview.trip.id}
              preview={completionPreview}
              user={user}
              busy={tripBusy}
              error={completionError}
              onViewInvoice={viewDeliveryInvoice}
              onClose={() => { if (!tripBusy) setCompletionPreview(null); }}
              onSubmit={handleConfirmComplete}
            />
          );
        }
        const isDispatch = deliveryWorkflow === 'dispatch';
        const isComplete = deliveryWorkflow === 'complete';
        const departureDate = row => (isComplete && row.departureTime) || row.plannedDeparture || row.rescheduledDate || row.scheduledDate;
        const departureLabel = row => {
          const date = departureDate(row);
          return date?.length > 10 ? formatDateTimeStr(date) : date;
        };
        const resetWorkflowFilters = () => {
          setWorkflowQuery('');
          setWorkflowDateRange(['', '']);
        };
        const openWorkflow = workflow => {
          resetWorkflowFilters();
          setDeliveryWorkflow(workflow);
        };
        const workflowTerm = workflowQuery.trim().toLowerCase();
        const workflowRows = deliveryWorkflow ? deliveries.filter(trip => (
          trip.deliveryType !== 'PICKUP'
          && (isDispatch ? ['SCHEDULED', 'RESCHEDULED'].includes(trip.status) : trip.status === 'IN_TRANSIT')
          && matchesDateRange(departureDate(trip), workflowFrom, workflowTo)
          && [trip.deliveryNumber, trip.routeName, trip.vehicleNumber, trip.driverName, trip.assistantStaffName, trip.notes]
            .some(value => String(value || '').toLowerCase().includes(workflowTerm))
        )) : filteredDeliveries;
        const deliveryColumns = [
          { label: 'Delivery number', className: 'delivery-trip-number', code: true, value: row => row.deliveryNumber },
          { label: 'Route', className: isDispatch ? 'delivery-dispatch-route' : undefined, value: row => row.routeName },
          { label: 'Vehicle', className: 'delivery-trip-vehicle', value: row => row.vehicleNumber },
          {
            label: isDispatch ? 'Driver / assistant' : 'Delivery / pickup contact',
            className: 'delivery-trip-contact',
            value: row => row.deliveryType === 'PICKUP' ? row.pickupName : [row.driverName, row.assistantStaffName].filter(Boolean).join(' / '),
            render: isDispatch ? row => <>
              <span>{row.driverName || '—'}</span>{' '}
              {row.assistantStaffName && <small className="delivery-dispatch-secondary">{row.assistantStaffName}</small>}
            </> : undefined,
          },
          {
            label: 'Departure date',
            className: 'erp-table-date delivery-trip-departure',
            value: departureLabel,
            render: isDispatch ? row => {
              const [date, time] = (departureLabel(row) || '—').split(' · ');
              return <><span>{date}</span>{' '}{time && <small className="delivery-dispatch-secondary">{time}</small>}</>;
            } : undefined,
          },
          {
            label: 'Status',
            className: 'delivery-trip-status',
            value: row => <StatusBadge status={row.status} label={row.deliveryType === 'PICKUP' && row.status === 'DELIVERED' ? 'Pickup' : row.status === 'DRAFT' ? 'DRAFT' : undefined} />,
          },
        ];
        if (isDispatch) {
          deliveryColumns.push({
            label: 'Remarks',
            className: 'delivery-trip-remarks',
            render: row => <span className="delivery-dispatch-remarks" title={row.notes || undefined}>{row.notes || '—'}</span>,
          });
        }

        const deliveriesDirectory = (
          <DeliveryDirectory
            className={`delivery-trips-directory${isDispatch ? ' delivery-dispatch-directory' : ''}`}
            title={deliveryWorkflow==='dispatch'?'Deliveries to dispatch':deliveryWorkflow==='complete'?'Deliveries to complete':'Delivery Trips'}
            toolbarActions={!deliveryWorkflow && <div className="delivery-toolbar-workflows">
              {canEditDelivery && <button type="button" className="erp-button delivery-dispatch-button" disabled={loading || tripBusy} onClick={() => openWorkflow('dispatch')}><Navigation size={15}/>Dispatch Delivery</button>}
              <button type="button" className="erp-button delivery-complete-button" disabled={loading || tripBusy} onClick={() => openWorkflow('complete')}><CheckCircle2 size={15}/>{hasPermission(user, 'DELIVERY_MANAGE') ? 'Complete Delivery' : 'Trip Activity'}</button>
            </div>}
            rows={workflowRows}
            query={deliveryWorkflow?workflowQuery:searchTerm}
            onQuery={deliveryWorkflow?setWorkflowQuery:setSearchTerm}
            loading={loading}
            onRefresh={fetchData}
            canEdit={row => canEditDelivery && !deliveryWorkflow && isEditableTrip(row)}
            onEdit={handleOpenEditTrip}
            onView={row=>{if(tripBusy)return;if(deliveryWorkflow==='dispatch')handleOpenDispatch(row);else if(deliveryWorkflow==='complete')handleOpenComplete(row);else loadTrip(row);}}
            onPrint={row=>loadTrip(row,true)}
            columns={deliveryColumns}
            filters={deliveryWorkflow ? <>
              <DateRangePicker documentType={isDispatch ? 'Planned departure' : 'Actual departure'}
                from={workflowFrom} to={workflowTo} onChange={(from, to) => setWorkflowDateRange([from, to])} />
              {(workflowTerm || workflowFrom || workflowTo) && renderResetFilterButton('Reset delivery workflow filters', resetWorkflowFilters)}
            </> : <><DateRangePicker documentType="Delivery" from={deliveryFrom} to={deliveryTo} onChange={(from,to)=>{setDeliveryFrom(from);setDeliveryTo(to);}}/><FilterSelect searchable={false} aria-label="Delivery status" title="Filter deliveries by status" value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="ALL">All Statuses</option><option value="PICKUP">Pickup</option>{['DRAFT','SCHEDULED','RESCHEDULED','IN_TRANSIT','DELIVERED','CANCELLED'].map(status=><option key={status} value={status}>{status==='IN_TRANSIT'?'On Delivery':status.toLowerCase().split('_').map(word=>word.charAt(0).toUpperCase()+word.slice(1)).join(' ')}</option>)}</FilterSelect>{(statusFilter !== 'ALL' || Boolean(searchTerm.trim()) || Boolean(deliveryFrom) || Boolean(deliveryTo)) && renderResetFilterButton('Reset delivery filters', () => {setStatusFilter('ALL');setDeliveryFrom('');setDeliveryTo('');setSearchTerm('');})}</>}
          />
        );
        if (!deliveryWorkflow) return deliveriesDirectory;
        return (
          <div className="grn-page onhold-editor onhold-warehouse-queue delivery-workflow-page delivery-workflow-queue" aria-labelledby="delivery-workflow-title">
            <header className="onhold-review-header">
              <div className="onhold-review-heading">
                <span className="onhold-review-symbol">
                  {deliveryWorkflow === 'dispatch' ? <Navigation size={20}/> : <CheckCircle2 size={20}/>}
                </span>
                <div>
                  <h1 className="erp-dialog-title" id="delivery-workflow-title" ref={focusDeliveryWorkflowTitle} tabIndex={-1}>
                    {deliveryWorkflow === 'dispatch' ? 'Dispatch Delivery' : hasPermission(user, 'DELIVERY_MANAGE') ? 'Complete Delivery' : 'Trip Activity'}
                  </h1>
                  <p>
                    {deliveryWorkflow === 'dispatch'
                      ? 'Select a scheduled delivery to confirm departure.'
                      : 'Select an in-transit delivery to view recorded payments and sales returns.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="onhold-review-close"
                aria-label={deliveryWorkflow === 'dispatch' ? 'Close dispatch delivery list' : 'Close complete delivery list'}
                disabled={tripBusy}
                onClick={() => setDeliveryWorkflow(null)}
              >
                <X size={18}/>
              </button>
            </header>
            <div className="grn-form-body onhold-review-body">
              {deliveriesDirectory}
            </div>
          </div>
        );
      })()}



      {canViewCurrentTab && currentTab==='routes' && (

        <CustomersHub

          activeSubTab="groups"

          deliveryMode

          onWorkspaceChange={setIsRouteWorkspaceOpen}

        />

      )}

      {canViewCurrentTab && currentTab==='vehicles' && <DeliveryDirectory title="Vehicles" toolbarActions={<button type="button" className={`erp-button erp-button-primary${!canPerformAction(user,'delivery','create') ? ' erp-action-restricted' : ''}`} aria-disabled={!canPerformAction(user,'delivery','create') || undefined} onClick={() => guardAction(canPerformAction(user,'delivery','create'), { action: 'create a new vehicle', moduleName: 'Delivery Vehicles', permission: 'DELIVERY_CREATE' }, handleOpenCreateVehicle)}><Plus size={17}/>New Vehicle</button>} rows={vehicles.filter(row=>{

        const matchesSearch = [row.vehicleNumber,row.model,row.vehicleType,row.assignedStaffName,row.assignedStaffEmployeeCode,row.notes].some(value=>String(value || '').toLowerCase().includes(vehicleSearch.toLowerCase()));

        const matchesStatus = vehicleStatusFilter === 'ALL' || row.status === vehicleStatusFilter;

        return matchesSearch && matchesStatus;

      })} query={vehicleSearch} onQuery={setVehicleSearch} loading={loading} onRefresh={fetchData} filters={<><FilterSelect aria-label="Vehicle status" title="Filter vehicles by status" value={vehicleStatusFilter} onChange={event=>setVehicleStatusFilter(event.target.value)}><option value="ALL">All Statuses</option><option value="AVAILABLE">Available</option><option value="ON_DELIVERY">On Delivery</option><option value="IN_GARAGE">In Garage</option><option value="IN_SERVICE">In Service</option><option value="DRAFT">Draft</option></FilterSelect>{(vehicleStatusFilter !== 'ALL' || Boolean(vehicleSearch.trim())) && renderResetFilterButton('Reset vehicle filters', () => {setVehicleStatusFilter('ALL');setVehicleSearch('');})}</>} columns={[{label:'Plate number',code:true,value:row=>row.vehicleNumber || `Vehicle draft #${row.id}`},{label:'Vehicle model',value:row=>row.model},{label:'Type',value:row=>row.vehicleType},{label:'Responsible staff',value:row=>[row.assignedStaffName,row.assignedStaffEmployeeCode].filter(Boolean).join(' / ') || 'Unassigned'},{label:'Capacity (kg)',value:row=>row.capacityKg},{label:'Status',status:true,value:row=>row.status},{label:'Remarks',value:row=>row.notes}]} canEdit={canEditDelivery} onDelete={row=>vehicleDeletion.requestDeletion({...row,name:row.vehicleNumber || `Vehicle draft #${row.id}`})} onView={setViewingVehicle} onEdit={row=>{setVehicleForm({...row,capacityKg:row.capacityKg ?? '',notes:row.notes || ''});setShowVehicleModal(true);}}/>}



      {showDispatchModal && selectedTrip && <DeliveryActionDialog mode="dispatch" trip={selectedTrip} form={dispatchForm} setForm={setDispatchForm} busy={tripBusy} onClose={()=>setShowDispatchModal(false)} onConfirm={handleConfirmDispatch}/>}

      {showRescheduleModal && selectedTrip && <DeliveryActionDialog mode="reschedule" trip={selectedTrip} form={rescheduleForm} setForm={setRescheduleForm} busy={tripBusy} onClose={()=>setShowRescheduleModal(false)} onConfirm={handleConfirmReschedule}/>}


      {showCancelModal && selectedTrip && <DeliveryActionDialog mode="cancel" trip={selectedTrip} form={cancelForm} setForm={setCancelForm} busy={tripBusy} onClose={()=>setShowCancelModal(false)} onConfirm={handleConfirmCancel}/>}



      {showManifestModal && selectedTrip && !viewingDeliveryInvoice && (() => {
        const baseInvoices = selectedTrip.invoices || [];
        const existingNumbers = new Set(baseInvoices.map(inv => String(inv.invoiceNumber || '').toUpperCase()));
        const notDeliveredRows = (selectedTrip.notDeliveredInvoiceNumbers || [])
          .filter(num => num && !existingNumbers.has(String(num).toUpperCase()))
          .map(num => {
            const detail = (selectedTrip.notDeliveredInvoices || []).find(
              inv => String(inv.invoiceNumber || '').toUpperCase() === String(num).toUpperCase()
            ) || (pendingInvoices || []).find(
              inv => String(inv.invoiceNumber || '').toUpperCase() === String(num).toUpperCase()
            );
            return detail
              ? { ...detail, deliveryStatus: 'NOT_DELIVERED' }
              : { id: `not-delivered-${num}`, invoiceNumber: num, customerName: '—', address: '—', netTotal: 0, paidAmount: 0, deliveryStatus: 'NOT_DELIVERED', _isPlaceholder: true };
          });
        const manifestRows = [...baseInvoices, ...notDeliveredRows];
        const totalPaidInDelivery = selectedTrip._tripPaymentsTotal != null
          ? selectedTrip._tripPaymentsTotal
          : manifestRows.reduce((sum, row) => sum + getRowTripPaid(row, selectedTrip), 0);
        const totalPaidLabel = `LKR ${totalPaidInDelivery.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        return <PurchaseInspectionModal type="Delivery" number={selectedTrip.deliveryNumber} status={selectedTrip.status} statusLabel={selectedTrip.deliveryType === 'PICKUP' && selectedTrip.status === 'DELIVERED' ? 'Pickup' : selectedTrip.status === 'DRAFT' ? 'DRAFT' : undefined} rows={manifestRows} columns={invoiceColumns} onRowClick={row => { if (!row._isPlaceholder) viewDeliveryInvoice(row); }} tableToolbar tableSearchPlaceholder="Search invoice or customer..." tableSearchLabel="Search delivery invoices" emptyMessage="No matching invoices found." onPrint={()=>printTrip(selectedTrip)} onClose={()=>{setShowLoadingSheetModal(false);setShowManifestModal(false);}} tableActions={(
        <>
          {selectedTrip.deliveryType!=='PICKUP' && (
            <button type="button" className="btn btn-glass erp-button delivery-popup-loading-sheet" aria-label="Open Loading Sheet" onClick={()=>setShowLoadingSheetModal(true)}>
              <ClipboardList size={15}/> Loading Sheet
            </button>
          )}
          {(selectedTrip.invoices || []).length>0 && (
            <button type="button" className="purchase-inspection-table-print delivery-popup-print-invoices" aria-label="Print Delivery Invoices" disabled={printingInvoices} onClick={()=>printDeliveryInvoices(selectedTrip)}>
              <FileText size={15}/> {printingInvoices ? 'Preparing Invoices...' : 'Print Invoices'}
            </button>
          )}
        </>
      )} details={selectedTrip.deliveryType==='PICKUP' ? [
        {label:'Method',value:'Customer pickup',icon:Truck},
        {label:'Pickup person',value:selectedTrip.pickupName,icon:UserRound},
        {label:'NIC',value:selectedTrip.pickupNic,icon:UserRound},
        {label:'Vehicle',value:selectedTrip.vehicleNumber,icon:Truck},
        {label:'Collected at',value:formatDateTimeStr(selectedTrip.pickupCollectedAt),icon:Calendar},
        {label:'Total amount paid',value:totalPaidLabel,icon:FileText},
        {label:'Cancelled reason',value:selectedTrip.cancellationReason,icon:MessageSquare},
        {label:'Remarks',value:String(selectedTrip.notes || '').split(/\r?\n/).map(s=>s.replace(/^Trip reconciliation:\s*/i,'').trim()).filter(Boolean).at(-1) || '',icon:MessageSquare},
      ] : (() => {
        const timing = getTripTimingFields(selectedTrip);
        const isCancelledTrip = selectedTrip.status === 'CANCELLED' || Boolean(selectedTrip.cancellationReason) || Boolean(selectedTrip.cancellationDate);
        const latestRemark = String(selectedTrip.notes || '').split(/\r?\n/).map(s=>s.replace(/^Trip reconciliation:\s*/i,'').trim()).filter(Boolean).at(-1) || '';
        return [
          {label:'Route',value:selectedTrip.routeName,icon:Navigation},
          {label:'Vehicle',value:selectedTrip.vehicleNumber,icon:Truck},
          {label:'Driver',value:selectedTrip.driverName,icon:UserRound},
          {label:'Assistant',value:selectedTrip.assistantStaffName,icon:UserRound},
          {label:'Total amount paid',value:totalPaidLabel,icon:FileText},
          {label:timing.departureLabel,value:timing.departureValue,icon:Calendar},
          {label:timing.arrivalLabel,value:timing.arrivalValue,icon:CalendarClock},
          ...(isCancelledTrip
            ? [
                {label:'Cancelled reason',value:selectedTrip.cancellationReason,icon:MessageSquare},
              ]
            : [
                {label:'Rescheduled reason',value:selectedTrip.rescheduleReason,icon:MessageSquare},
              ]),
          {label:'Remarks',value:latestRemark,icon:MessageSquare},
          ...(selectedTrip.invoicePaymentTerms?.length ? [{
            label:'Payment terms',wide:true,icon:FileText,
            value:selectedTrip.invoicePaymentTerms.map(terms =>
              `${terms.invoiceNumber} · ${terms.method === 'CREDIT' ? 'Credit' : 'Bill to bill'} · LKR ${Number(terms.amount).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}`).join(' | '),
          }] : []),
          ...(selectedTrip.rejectedReturns?.length?[{label:'Rejected goods to hand back',wide:true,icon:MessageSquare,value:selectedTrip.rejectedReturns.map(record=>`${record.customerName} · ${record.returnNumber} · ${record.invoiceNumber}: ${record.items.map(item=>`${item.productName} × ${item.quantity}`).join(', ')}`).join(' | ')}]:[]),
        ];
      })()} detailActions={[
        ...(canEditDelivery ? [
        ...(isEditableTrip(selectedTrip)?[{label:selectedTrip.deliveryType==='PICKUP'?'Edit Pickup':'Edit Delivery',ariaLabel:selectedTrip.deliveryType==='PICKUP'?'Edit Pickup':'Edit Delivery',icon:Edit2,onClick:()=>handleOpenEditTrip(selectedTrip)}]:[]),
        ...(['SCHEDULED','RESCHEDULED'].includes(selectedTrip.status)?[{label:'Reschedule Delivery',icon:CalendarClock,tone:'warning',onClick:()=>handleOpenReschedule(selectedTrip)}]:[]),
        ...((['DRAFT','SCHEDULED','RESCHEDULED','IN_TRANSIT'].includes(selectedTrip.status) || (selectedTrip.deliveryType==='PICKUP' && selectedTrip.status==='DELIVERED'))?[{label:selectedTrip.deliveryType==='PICKUP'?'Cancel Pickup':'Cancel Delivery',ariaLabel:selectedTrip.deliveryType==='PICKUP'?'Cancel Pickup':'Cancel Delivery',icon:X,tone:'danger',onClick:()=>handleOpenCancel(selectedTrip)}]:[]),
        ] : []),
      ]}/>;
      })()}

      {showManifestModal && showLoadingSheetModal && selectedTrip && selectedTrip.deliveryType!=='PICKUP' && !viewingDeliveryInvoice && (
        <DeliveryLoadingSheetModal
          trip={selectedTrip}
          warehouses={warehouses}
          onClose={()=>setShowLoadingSheetModal(false)}
          onPrintLoadingSheet={()=>printDeliveryLoadingSheet(selectedTrip, warehouses)}
        />
      )}

      {viewingDeliveryInvoice && <InvoiceViewModal invoice={viewingDeliveryInvoice} onClose={()=>setViewingDeliveryInvoice(null)}/>}

      {vehicleDeletion.deletionDialog}

      {viewingVehicle && <VehicleDetailsModal onDelete={()=>vehicleDeletion.requestDeletion({...viewingVehicle,name:viewingVehicle.vehicleNumber || `Vehicle draft #${viewingVehicle.id}`})} vehicle={viewingVehicle} canManage={canEditDelivery} onClose={()=>setViewingVehicle(null)} onEdit={()=>{setVehicleForm({...viewingVehicle,capacityKg:viewingVehicle.capacityKg ?? '',notes:viewingVehicle.notes || ''});setViewingVehicle(null);setShowVehicleModal(true);}} onChangeStatus={()=>handleOpenVehicleStatusChange(viewingVehicle)}/>}

      {vehicleStatusTransition && <PurchasingStatusDialog

        title="Change Vehicle Status"

        confirmLabel="Save changes"

        closeLabel="Cancel"

        pending={{
          ...vehicleStatusTransition,
          description: vehicleStatusTransition.vehicle.deliveryAssigned && vehicleStatusTransition.target === 'IN_GARAGE'
            ? 'Scheduled deliveries stay assigned. Mark the vehicle available or assign another vehicle before dispatch.'
            : undefined,
        }}

        targetOptions={vehicleStatusTransition.targets
          .map(status => status === vehicleStatusTransition.current
            ? {value: status, label: 'Update service completion'} : status)}

        onTargetChange={newTarget=>setVehicleStatusTransition(prev=>({...prev,target:newTarget}))}

        reason={vehicleStatusReason}

        onReasonChange={setVehicleStatusReason}

        reasonPlaceholder="Explain why this vehicle status needs to change..."

        busy={vehicleStatusBusy}
        disableConfirm={vehicleStatusTransition.target === 'IN_SERVICE'
          && (!vehicleStatusTransition.serviceEndsAt
            || vehicleStatusTransition.serviceEndsAt <= currentBusinessDateTime()
            || (vehicleStatusTransition.current === 'IN_SERVICE'
              && vehicleStatusTransition.serviceEndsAt === normalizeScheduleDateTime(vehicleStatusTransition.vehicle.serviceEndsAt)))}

        onClose={()=>!vehicleStatusBusy && setVehicleStatusTransition(null)}

        onConfirm={handleConfirmVehicleStatusChange}

      >
        {vehicleStatusTransition.target === 'IN_SERVICE' && (
          <DatePicker
            label="Expected service completion"
            ariaLabel="Expected service completion"
            timeLabel="Service completion time"
            value={vehicleStatusTransition.serviceEndsAt}
            onChange={value=>setVehicleStatusTransition(prev=>({...prev,serviceEndsAt:value}))}
            minDateTime={addMinutesToScheduleDateTime(currentBusinessDateTime())}
            disabled={vehicleStatusBusy}
            includeTime
            required
          />
        )}
      </PurchasingStatusDialog>}



      {viewingRoute && <PurchaseInspectionModal type="Route" number={viewingRoute.routeCode || viewingRoute.routeName} status={viewingRoute.status || (viewingRoute.isActive?'ACTIVE':'INACTIVE')} tableToolbar tableSearchPlaceholder="Search customer code or name..." tableSearchLabel="Search route customers" emptyMessage="No matching customers found." rows={customers.filter(customer=>(viewingRoute.customerIds || []).map(String).includes(String(customer.id)) || String(customer.routeId)===String(viewingRoute.id))} columns={[{label:'Customer code',value:row=>row.customerCode || row.code},{label:'Customer',value:row=>row.name || row.customerName},{label:'Phone',value:row=>row.phone},{label:'Address',value:row=>row.address}]} onClose={()=>setViewingRoute(null)} details={[{label:'Route',value:viewingRoute.routeName},{label:'Area',value:viewingRoute.area},{label:'Assigned staff',value:viewingRoute.assignedStaffName},{label:'Remarks',value:viewingRoute.description}]} detailActions={canEditDelivery?[{label:'Edit Route',icon:Edit2,onClick:()=>{handleOpenRouteView(viewingRoute);setViewingRoute(null);}}]:[]}/>}

      {/* MODAL 6: DELIVERY ROUTE VIEW POPUP (SPLIT 2 COLUMNS)          */}

      {/* ------------------------------------------------------------- */}

      {(selectedRoute || isCreatingRoute) && (

        <div

          className="modal-backdrop delivery-dialog"

          style={{ padding: '12px', zIndex: 1100, overflowY: 'auto' }}

        >

          <div

            className="glass-modal"

            style={{

              width: '100%',

              maxWidth: '1040px',

              backgroundColor: '#ffffff',

              borderRadius: '12px',

              border: '1px solid #cbd5e1',

              boxShadow: '0 20px 35px -8px rgba(15, 23, 42, 0.2), 0 10px 15px -6px rgba(15, 23, 42, 0.08)',

              height: 'min(640px, 86vh)',

              display: 'flex',

              flexDirection: 'column',

              overflow: 'hidden',

            }}

            onClick={(e) => e.stopPropagation()}

          >

            {/* Modal Header */}

            <div

              style={{

                padding: '14px 22px',

                borderBottom: '1px solid #e2e8f0',

                display: 'flex',

                justifyContent: 'space-between',

                alignItems: 'center',

                backgroundColor: '#ffffff',

                flexShrink: 0,

              }}

            >

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>

                <h3 style={{ margin: 0, fontSize: 'var(--erp-text-section)', fontWeight: 700, color: '#0f172a' }}>

                  {isCreatingRoute ? 'New Delivery Route' : `Manage Delivery Route: ${routeEditForm.name}`}

                </h3>

                <span

                  style={{

                    fontSize: 'var(--erp-text-caption)',

                    fontWeight: 600,

                    backgroundColor: '#f0f9ff',

                    color: '#0284c7',

                    border: '1px solid #bae6fd',

                    padding: '2px 8px',

                    borderRadius: '9999px',

                  }}

                >

                  {routeEditForm.selectedCustomerIds.length} Assigned

                </span>

              </div>

              <button

                type="button"

                onClick={handleCloseRouteView}

                style={{

                  background: 'transparent',

                  border: 'none',

                  cursor: 'pointer',

                  color: '#64748b',

                  padding: '4px',

                  display: 'flex',

                  alignItems: 'center',

                  justifyContent: 'center',

                }}

                title="Close"

              >

                <X size={20} />

              </button>

            </div>



            {/* Modal Body: Split into Two Columns */}

            <div

              style={{

                display: 'grid',

                gridTemplateColumns: 'minmax(280px, 340px) 1fr',

                gap: '20px',

                padding: '18px 22px',

                overflow: 'hidden',

                flex: 1,

                minHeight: 0,

              }}

            >

              {/* LEFT COLUMN: Text Fields & Settings (Sticky/Fixed - No Scroll) */}

              <div

                style={{

                  display: 'flex',

                  flexDirection: 'column',

                  gap: '14px',

                  overflowY: 'auto',

                }}

              >

                <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '16px' }}>

                  <div style={{ fontWeight: 700, fontSize: 'var(--erp-text-button)', color: '#0f172a', marginBottom: '14px' }}>

                    Delivery Route Details

                  </div>



                  {/* Route Code Input */}

                  <div style={{ marginBottom: '14px' }}>

                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>

                      Route Code

                    </label>

                    <input className="erp-field"

                      type="text"

                      placeholder="e.g. DR-001"

                      value={routeEditForm.routeCode}

                      onChange={(e) => setRouteEditForm({ ...routeEditForm, routeCode: e.target.value })}

                      style={{

                        width: '100%',

                        height: '38px',

                        padding: '0 12px',

                        border: '1px solid #cbd5e1',

                        backgroundColor: '#ffffff',

                        boxSizing: 'border-box',

                      }}

                    />

                  </div>



                  {/* Route Name Input */}

                  <div style={{ marginBottom: '14px' }}>

                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>

                      Route Name *

                    </label>

                    <input className="erp-field"

                      type="text"

                      placeholder="e.g. Colombo Western Corridor"

                      value={routeEditForm.name}

                      onChange={(e) => setRouteEditForm({ ...routeEditForm, name: e.target.value })}

                      style={{

                        width: '100%',

                        height: '38px',

                        padding: '0 12px',

                        border: '1px solid #cbd5e1',

                        backgroundColor: '#ffffff',

                        boxSizing: 'border-box',

                      }}

                    />

                  </div>



                  {/* Responsible Staff Dropdown */}

                  <div style={{ marginBottom: '14px' }}>

                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>

                      Assigned Staff Member / Driver

                    </label>

                    <FilterSelect variant="field"

                      aria-label="Assigned route staff" value={routeEditForm.assignedStaffId}

                      onChange={(e) => setRouteEditForm({ ...routeEditForm, assignedStaffId: e.target.value })}

                      style={{

                        width: '100%',

                        height: '38px',

                        padding: '0 28px 0 12px',

                        borderRadius: '6px',

                        border: '1px solid #cbd5e1',

                        fontSize: 'var(--erp-text-button)',

                        backgroundColor: '#ffffff',

                        boxSizing: 'border-box',

                        appearance: 'none',

                        backgroundImage: `url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2214%22%20height%3D%2214%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%2364748b%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpolyline%20points%3D%226%209%2012%2015%2018%209%22%3E%3C%2Fpolyline%3E%3C%2Fsvg%3E")`,

                        backgroundRepeat: 'no-repeat',

                        backgroundPosition: 'right 10px center',

                      }}

                    >

                      <option value="">None (Unassigned)</option>

                      {employees.map((s) => (

                        <option key={s.id} value={s.id}>

                          {s.fullName || s.name} {s.role ? `— ${s.role}` : (s.employeeCode ? `(${s.employeeCode})` : '')}

                        </option>

                      ))}

                    </FilterSelect>

                  </div>



                  {/* Area / Territory */}

                  <div style={{ marginBottom: '14px' }}>

                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>

                      Territory / Area

                    </label>

                    <input className="erp-field"

                      type="text"

                      placeholder="e.g. Western Province / Colombo 01-15"

                      value={routeEditForm.area}

                      onChange={(e) => setRouteEditForm({ ...routeEditForm, area: e.target.value })}

                      style={{

                        width: '100%',

                        height: '38px',

                        padding: '0 12px',

                        border: '1px solid #cbd5e1',

                        backgroundColor: '#ffffff',

                        boxSizing: 'border-box',

                      }}

                    />

                  </div>





                  {/* Description Input */}

                  <div>

                    <label style={{ display: 'block', fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155', marginBottom: '5px' }}>

                      Route Description / Notes

                    </label>

                    <textarea className="erp-field"

                      rows="3"

                      placeholder="e.g. Daily wholesale distribution to supermarkets and convenience stores"

                      value={routeEditForm.description}

                      onChange={(e) => setRouteEditForm({ ...routeEditForm, description: e.target.value })}

                      style={{

                        width: '100%',

                        padding: '8px 12px',

                        border: '1px solid #cbd5e1',

                        backgroundColor: '#ffffff',

                        boxSizing: 'border-box',

                        resize: 'vertical',

                      }}

                    />

                  </div>

                </div>

              </div>



              {/* RIGHT COLUMN: Assigned Customers Table & Workspace */}

              <div

                style={{

                  display: 'flex',

                  flexDirection: 'column',

                  gap: '10px',

                  minHeight: 0,

                  height: '100%',

                }}

              >

                {/* Top Row: Small Route Summary on Table Side & Assign Customer Button */}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>

                  {/* Small Route Summary */}

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>

                    <span style={{ fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155' }}>

                      Route Summary:

                    </span>

                    <span

                      style={{

                        fontSize: 'var(--erp-text-caption)',

                        fontWeight: 700,

                        backgroundColor: '#f0f9ff',

                        color: '#0284c7',

                        padding: '2px 8px',

                        borderRadius: '9999px',

                        border: '1px solid #bae6fd',

                      }}

                    >

                      {routeEditForm.selectedCustomerIds.length} Assigned Customer{routeEditForm.selectedCustomerIds.length === 1 ? '' : 's'}

                    </span>

                  </div>



                  {/* Assign Customer Button (Opens Small Popup) */}

                  <button className="erp-button erp-button-primary"

                    type="button"

                    onClick={() => {

                      setShowAssignCustomerModal(true);

                      setAssignCustomerSearch('');

                    }}

                    style={{

                      display: 'inline-flex',

                      alignItems: 'center',

                      gap: '6px',

                      padding: '0 14px',

                      height: '34px',

                      cursor: 'pointer',

                      transition: 'background-color 0.15s ease',

                      whiteSpace: 'nowrap',

                    }}

                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}

                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}

                  >

                    <Plus size={14} /> Assign Customer

                  </button>

                </div>



                {/* Table Side Search with Small Icon */}

                <div style={{ position: 'relative', width: '100%' }}>

                  <Search

                    size={14}

                    style={{

                      position: 'absolute',

                      left: '10px',

                      top: '10px',

                      color: '#94a3b8',

                      pointerEvents: 'none',

                    }}

                  />

                  <input className="erp-field"

                    type="text"

                    placeholder="Search assigned customers..."

                    value={customerSearchInRoute}

                    onChange={(e) => setCustomerSearchInRoute(e.target.value)}

                    style={{

                      width: '100%',

                      height: '34px',

                      padding: '0 28px 0 30px',

                      border: '1px solid #cbd5e1',

                      backgroundColor: '#ffffff',

                      boxSizing: 'border-box',

                    }}

                  />

                  {customerSearchInRoute && (

                    <button

                      type="button"

                      onClick={() => setCustomerSearchInRoute('')}

                      style={{

                        position: 'absolute',

                        right: '8px',

                        top: '8px',

                        background: 'transparent',

                        border: 'none',

                        cursor: 'pointer',

                        color: '#94a3b8',

                        padding: 0,

                      }}

                    >

                      <X size={14} />

                    </button>

                  )}

                </div>



                {/* Assigned Customers Table Container */}

                <div className="erp-table-frame"

                  style={{

                    border: '1px solid #e2e8f0',

                    borderRadius: '8px',

                    overflow: 'hidden',

                    backgroundColor: '#ffffff',

                    flex: 1,

                    minHeight: 0,

                    display: 'flex',

                    flexDirection: 'column',

                  }}

                >

                  <div className="erp-table-scroll" style={{ flex: 1, overflowY: 'auto' }}>

                    <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--erp-text-body)' }}>

                      <thead style={{ position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>

                        <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>

                          <th className="erp-table-heading">Customer</th>

                          <th className="erp-table-heading">Contact / Phone</th>

                          <th className="erp-table-heading">Status</th>

                          <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right' }}>Action</th>

                        </tr>

                      </thead>

                      <tbody>

                        {assignedCustomerList.length === 0 ? (

                          <tr>

                            <td className="erp-table-cell" colSpan="4" style={{ textAlign: 'center', color: '#94a3b8' }}>

                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>

                                <Users size={28} color="#cbd5e1" />

                                <div style={{ fontWeight: 600, color: '#475569', fontSize: 'var(--erp-text-field)' }}>

                                  {customerSearchInRoute ? 'No matching assigned customers found' : 'No customers assigned yet'}

                                </div>

                                <div style={{ fontSize: 'var(--erp-text-small)', color: '#94a3b8' }}>

                                  {customerSearchInRoute

                                    ? 'Try adjusting your search query above.'

                                    : 'Click the "Assign Customer" button above to search and add customers to this route.'}

                                </div>

                              </div>

                            </td>

                          </tr>

                        ) : (

                          assignedCustomerList.map((c) => (

                            <tr

                              key={c.id}

                              style={{ borderBottom: '1px solid #f1f5f9' }}

                              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}

                              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}

                            >

                              <td className="erp-table-cell">

                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>

                                  <div

                                    style={{

                                      width: '26px',

                                      height: '26px',

                                      borderRadius: '50%',

                                      backgroundColor: '#e0f2fe',

                                      color: '#0284c7',

                                      border: '1px solid #bae6fd',

                                      display: 'flex',

                                      alignItems: 'center',

                                      justifyContent: 'center',

                                      fontWeight: 600,

                                      fontSize: 'var(--erp-text-caption)',

                                    }}

                                  >

                                    {(c.name || 'C').slice(0, 1).toUpperCase()}

                                  </div>

                                  <div>

                                    <div style={{ fontWeight: 600, color: '#0f172a' }}>{c.name}</div>

                                    <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', fontFamily: 'monospace' }}>

                                      {c.code || c.customerCode}

                                    </div>

                                  </div>

                                </div>

                              </td>

                              <td className="erp-table-cell" style={{ color: '#334155' }}>

                                <div>{c.contactPerson || '—'}</div>

                                {c.phone && <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b' }}>{c.phone}</div>}

                              </td>

                              <td className="erp-table-cell">

                                <StatusBadge status={isCustomerActive(c) ? 'Active' : 'Inactive'} />

                              </td>

                              <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'right' }}>

                                <button data-tone="danger" aria-label="Remove customer from route" className="erp-button erp-table-icon-action"

                                  type="button"

                                  onClick={() => {

                                    setRouteEditForm({

                                      ...routeEditForm,

                                      selectedCustomerIds: routeEditForm.selectedCustomerIds.filter((id) => id !== String(c.id)),

                                    });

                                  }}

                                  style={{

                                    border: 'none',

                                    backgroundColor: 'transparent',

                                    color: '#dc2626',

                                    cursor: 'pointer',

                                    padding: '3px 6px',

                                  }}

                                  title="Remove customer from route"

                                ><Trash2 size={13}/></button>

                              </td>

                            </tr>

                          ))

                        )}

                      </tbody>

                    </table>

                  </div>

                </div>

              </div>

            </div>



            {/* Modal Footer */}

            <div

              style={{

                padding: '12px 22px',

                borderTop: '1px solid #e2e8f0',

                backgroundColor: '#ffffff',

                display: 'flex',

                justifyContent: 'flex-end',

                gap: '10px',

                flexShrink: 0,

              }}

            >

              <button className="erp-button"

                type="button"

                onClick={handleCloseRouteView}

                style={{

                  padding: '8px 18px',

                  border: '1px solid #cbd5e1',

                  backgroundColor: '#ffffff',

                  color: '#475569',

                  cursor: 'pointer',

                }}

              >

                Cancel

              </button>

              {isCreatingRoute && (

                <button

                  type="button"

                  onClick={(e) => handleSaveRouteView(e, { isDraft: true })}

                  style={{

                    display: 'inline-flex',

                    alignItems: 'center',

                    gap: '6px',

                    padding: '8px 18px',

                    borderRadius: '6px',

                    border: '1px solid #cbd5e1',

                    backgroundColor: '#f8fafc',

                    color: '#334155',

                    fontSize: 'var(--erp-text-field)',

                    fontWeight: 600,

                    cursor: 'pointer',

                    transition: 'all 0.15s ease',

                  }}

                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#f1f5f9'; }}

                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#f8fafc'; }}

                >

                  Save as Draft

                </button>

              )}

              <button

                type="button"

                onClick={handleSaveRouteView}

                disabled={!isCreatingRoute && !canEditDelivery}

                title={!isCreatingRoute && !canEditDelivery ? 'Only authorized staff can edit routes' : ''}

                style={{

                  display: 'inline-flex',

                  alignItems: 'center',

                  gap: '6px',

                  padding: '8px 20px',

                  borderRadius: '6px',

                  border: 'none',

                  backgroundColor: !isCreatingRoute && !canEditDelivery ? '#94a3b8' : '#0284c7',

                  color: '#ffffff',

                  fontSize: 'var(--erp-text-field)',

                  fontWeight: 600,

                  cursor: !isCreatingRoute && !canEditDelivery ? 'not-allowed' : 'pointer',

                  boxShadow: '0 2px 6px rgba(2, 132, 199, 0.25)',

                  transition: 'background-color 0.15s ease',

                }}

                onMouseEnter={(e) => {

                  if (isCreatingRoute || canEditDelivery) e.currentTarget.style.backgroundColor = '#0369a1';

                }}

                onMouseLeave={(e) => {

                  if (isCreatingRoute || canEditDelivery) e.currentTarget.style.backgroundColor = '#0284c7';

                }}

              >

                <Check size={16} />

                {isCreatingRoute ? 'Save New Delivery Route' : (!canEditDelivery ? 'View Only (Restricted)' : 'Update Delivery Route')}

              </button>

            </div>

          </div>

        </div>

      )}



      {/* ------------------------------------------------------------- */}

      {/* SMALL POPUP: Search & Assign Customers to Route               */}

      {/* ------------------------------------------------------------- */}

      {showAssignCustomerModal && (

        <div

          className="modal-backdrop delivery-dialog"

          style={{ padding: '12px', zIndex: 1150, backgroundColor: 'rgba(15, 23, 42, 0.55)', overflowY: 'auto' }}

        >

          <div

            className="glass-modal"

            style={{

              width: '100%',

              maxWidth: '520px',

              backgroundColor: '#ffffff',

              borderRadius: '12px',

              border: '1px solid #cbd5e1',

              boxShadow: '0 20px 35px -8px rgba(15, 23, 42, 0.25), 0 10px 15px -6px rgba(15, 23, 42, 0.1)',

              maxHeight: '80vh',

              display: 'flex',

              flexDirection: 'column',

              overflow: 'hidden',

            }}

            onClick={(e) => e.stopPropagation()}

          >

            {/* Header */}

            <div

              style={{

                padding: '14px 18px',

                borderBottom: '1px solid #e2e8f0',

                display: 'flex',

                justifyContent: 'space-between',

                alignItems: 'center',

              }}

            >

              <div>

                <h4 style={{ margin: 0, fontSize: 'var(--erp-text-nav)', fontWeight: 700, color: '#0f172a' }}>

                  Assign Customers to Route

                </h4>

                <p style={{ margin: '2px 0 0 0', fontSize: 'var(--erp-text-small)', color: '#64748b' }}>

                  Search and add customers to {routeEditForm.name || 'this delivery route'}.

                </p>

              </div>

              <button

                type="button"

                onClick={() => setShowAssignCustomerModal(false)}

                style={{

                  background: 'transparent',

                  border: 'none',

                  cursor: 'pointer',

                  color: '#64748b',

                  padding: '4px',

                }}

                title="Close"

              >

                <X size={18} />

              </button>

            </div>



            {/* Search Input */}

            <div style={{ padding: '12px 18px', borderBottom: '1px solid #f1f5f9', backgroundColor: '#f8fafc' }}>

              <div style={{ position: 'relative' }}>

                <Search

                  size={14}

                  style={{

                    position: 'absolute',

                    left: '10px',

                    top: '10px',

                    color: '#94a3b8',

                    pointerEvents: 'none',

                  }}

                />

                <input className="erp-field"

                  type="text"

                  placeholder="Search by name, code, phone, address..."

                  value={assignCustomerSearch}

                  onChange={(e) => setAssignCustomerSearch(e.target.value)}

                  autoFocus

                  style={{

                    width: '100%',

                    height: '34px',

                    padding: '0 28px 0 32px',

                    border: '1px solid #cbd5e1',

                    backgroundColor: '#ffffff',

                    boxSizing: 'border-box',

                  }}

                />

                {assignCustomerSearch && (

                  <button

                    type="button"

                    onClick={() => setAssignCustomerSearch('')}

                    style={{

                      position: 'absolute',

                      right: '8px',

                      top: '8px',

                      background: 'transparent',

                      border: 'none',

                      cursor: 'pointer',

                      color: '#94a3b8',

                      padding: 0,

                    }}

                  >

                    <X size={13} />

                  </button>

                )}

              </div>

            </div>



            {/* Customers List */}

            <div style={{ flex: 1, overflowY: 'auto', padding: '6px 12px', maxHeight: '360px' }}>

              {availableCustomersToAssign.length === 0 ? (

                <div style={{ padding: '30px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 'var(--erp-text-body)' }}>

                  No matching customers found.

                </div>

              ) : (

                availableCustomersToAssign.map((c) => {

                  const isAssigned = routeEditForm.selectedCustomerIds.includes(String(c.id));

                  const otherRoutes = routes.filter(

                    (r) => r.id !== (selectedRoute?.id) && r.customerIds && r.customerIds.includes(String(c.id))

                  );



                  return (

                    <div

                      key={c.id}

                      onClick={() => {

                        if (isAssigned) {

                          setRouteEditForm({

                            ...routeEditForm,

                            selectedCustomerIds: routeEditForm.selectedCustomerIds.filter((id) => id !== String(c.id)),

                          });

                        } else {

                          setRouteEditForm({

                            ...routeEditForm,

                            selectedCustomerIds: [...routeEditForm.selectedCustomerIds, String(c.id)],

                          });

                        }

                      }}

                      style={{

                        display: 'flex',

                        alignItems: 'center',

                        justifyContent: 'space-between',

                        padding: '8px 10px',

                        borderRadius: '6px',

                        borderBottom: '1px solid #f1f5f9',

                        cursor: 'pointer',

                        backgroundColor: isAssigned ? '#f0fdf4' : 'transparent',

                        transition: 'background-color 0.15s ease',

                      }}

                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = isAssigned ? '#dcfce7' : '#f8fafc')}

                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = isAssigned ? '#f0fdf4' : 'transparent')}

                    >

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>

                        <div

                          style={{

                            width: '26px',

                            height: '26px',

                            borderRadius: '50%',

                            backgroundColor: '#e0f2fe',

                            color: '#0284c7',

                            border: '1px solid #bae6fd',

                            display: 'flex',

                            alignItems: 'center',

                            justifyContent: 'center',

                            fontWeight: 600,

                            fontSize: 'var(--erp-text-caption)',

                            flexShrink: 0,

                          }}

                        >

                          {(c.name || 'C').slice(0, 1).toUpperCase()}

                        </div>

                        <div style={{ minWidth: 0, flex: 1 }}>

                          <div style={{ fontWeight: 600, fontSize: 'var(--erp-text-body)', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>

                            {c.name}

                          </div>

                          <div style={{ fontSize: 'var(--erp-text-caption)', color: '#64748b', display: 'flex', alignItems: 'center', gap: '6px' }}>

                            <span>{c.code || c.customerCode}</span>

                            {otherRoutes.length > 0 && (

                              <span style={{ color: '#1d4ed8', backgroundColor: '#eff6ff', border: '1px solid #dbeafe', padding: '1px 6px', borderRadius: '4px', fontSize: 'var(--erp-text-caption)', fontWeight: 500 }}>

                                Also in: {otherRoutes.map((r) => r.routeName || r.name).join(', ')}

                              </span>

                            )}

                          </div>

                        </div>

                      </div>



                      {isAssigned && (

                        <span

                          style={{

                            marginLeft: '10px',

                            display: 'inline-flex',

                            alignItems: 'center',

                            gap: '4px',

                            padding: '4px 10px',

                            borderRadius: '5px',

                            fontSize: 'var(--erp-text-caption)',

                            fontWeight: 600,

                            border: '1px solid #bbf7d0',

                            backgroundColor: '#f0fdf4',

                            color: '#15803d',

                            flexShrink: 0,

                          }}

                        >

                          <Check size={12} /> Assigned

                        </span>

                      )}

                    </div>

                  );

                })

              )}

            </div>



            {/* Footer */}

            <div

              style={{

                padding: '10px 18px',

                borderTop: '1px solid #e2e8f0',

                display: 'flex',

                justifyContent: 'space-between',

                alignItems: 'center',

                backgroundColor: '#ffffff',

              }}

            >

              <span style={{ fontSize: 'var(--erp-text-small)', color: '#64748b' }}>

                <strong style={{ color: '#0f172a' }}>{routeEditForm.selectedCustomerIds.length}</strong> customer{routeEditForm.selectedCustomerIds.length === 1 ? '' : 's'} in route

              </span>

              <button className="erp-button erp-button-primary"

                type="button"

                onClick={() => setShowAssignCustomerModal(false)}

                style={{

                  padding: '6px 18px',

                  cursor: 'pointer',

                  transition: 'background-color 0.15s ease',

                }}

                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#0369a1')}

                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#0284c7')}

              >

                Done

              </button>

            </div>

          </div>

        </div>

      )}



    </div>

  );

}

