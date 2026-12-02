import SalesTableEmptyState from '../components/SalesTableEmptyState';
import { usePurchaseItemRemoval } from '../hooks/usePurchaseItemRemoval';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  FileText,
  Plus,
  Search,
  Printer,
  RefreshCw,
  RotateCcw,
  X,
  Calendar,
  Edit2,
  Trash2,
  AlertTriangle,
  Layers,
} from 'lucide-react';
import { quotationApi, customerApi, productApi, inventoryApi } from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { canEditModule } from '../utils/permissionUtils';
import { usePurchasingStatusChange } from '../hooks/usePurchasingStatusChange';
import { formatBusinessDate } from '../utils/invoiceMapping';
import { readNumericInput } from '../utils/numericInput';
import { printA4Report } from '../utils/printReport';
import { printQuotationDocument } from '../utils/quotationPrint';
import DateRangePicker, { matchesDateRange } from '../components/DateRangePicker';
import DatePicker from '../components/DatePicker';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import CustomerSearch from '../components/CustomerSearch';
import QuotationDetailsModal from '../components/QuotationDetailsModal';
import './QuotationView.css';
import '../components/PurchasingAppearance.css';
import '../components/AllocationWorkspace.css';

const getDefaultValidUntil = () => {
  const d = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const toDateOnly = (val) => {
  if (!val) return getDefaultValidUntil();
  if (typeof val === 'string') {
    return val.slice(0, 10);
  }
  return getDefaultValidUntil();
};

const formatDateTime = (val) => {
  if (!val) return '—';
  if (typeof val === 'string') {
    if (val.includes('T')) {
      const [d, t] = val.split('T');
      if (!t || t.startsWith('23:59') || t.startsWith('00:00')) {
        return d;
      }
      return `${d} ${t.substring(0, 5)}`;
    }
    return val;
  }
  return val;
};

const INITIAL_STAGING_ITEM = {
  productId: '',
  productCode: '',
  productName: '',
  unitOfMeasure: 'PCS',
  quantity: 1,
  currentQuantity: 0,
  stockLoading: false,
  unitPrice: 0,
  currentSellingPrice: 0,
  costPrice: null,
  discountRate: 0,
  discountAmount: 0,
  lineTotal: 0,
};

const INITIAL_FORM_DATA = {
  quotationNumber: '',
  quotationDate: formatBusinessDate(),
  validUntil: getDefaultValidUntil(),
  customerId: '',
  customerName: '',
  customerPhone: '',
  customerEmail: '',
  customerAddress: '',
  status: 'CREATED',
  notes: '',
  terms: '',
  items: [],
};

const QuotationView = React.forwardRef(function QuotationView(props, ref) {
  const { user } = useAuth();
  const canManage =
    canEditModule(user, 'QUOTATION') ||
    (user?.permissions || []).includes('QUOTATION_MANAGE') ||
    (user?.permissions || []).includes('SALES_CREATE');

  const [showQuotationForm, setShowQuotationForm] = useState(false);
  useEffect(() => {
    props.onFormModeChange?.(showQuotationForm);
    return () => props.onFormModeChange?.(false);
  }, [showQuotationForm, props.onFormModeChange]);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [quotations, setQuotations] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [stockBalances, setStockBalances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editingQuotationId, setEditingQuotationId] = useState(null);
  const [editingQuotationStatus, setEditingQuotationStatus] = useState(null);

  // Staging line workstation
  const [stagingItem, setStagingItem] = useState({ ...INITIAL_STAGING_ITEM });
  const [editingLineIndex, setEditingLineIndex] = useState(null);
  const [productQuery, setProductQuery] = useState('');
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const productSearchContainerRef = useRef(null);
  const productSearchInputRef = useRef(null);
  const dropdownListRef = useRef(null);
  const qtyInputRef = useRef(null);
  const discountInputRef = useRef(null);

  // Form state
  const [formData, setFormData] = useState({ ...INITIAL_FORM_DATA });

  // Add Customer Modal
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerSaveError, setCustomerSaveError] = useState('');

  // Inspection modal
  const [selectedQuotation, setSelectedQuotation] = useState(null);

  const { addToast } = useToast();
  const { requestStatusChange, statusChangeDialog } = usePurchasingStatusChange();

  const resetStagingItem = () => {
    setEditingLineIndex(null);
    setStagingItem({ ...INITIAL_STAGING_ITEM });
    setProductQuery('');
    setShowProductDropdown(false);
    setHighlightedIndex(0);
  };

  const handleRemoveItem = (index) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
    if (editingLineIndex === index) {
      resetStagingItem();
    }
  };

  const { requestRemove, removalDialog } = usePurchaseItemRemoval({
    items: formData.items,
    products: products,
    onRemove: handleRemoveItem,
    requireReason: false,
    title: 'Remove product from quotation?',
    description: 'Are you sure you want to remove this product from the quotation table?',
    confirmLabel: 'Remove product',
  });

  const resetAllForm = () => {
    setEditingQuotationId(null);
    setEditingQuotationStatus(null);
    setFormData({
      ...INITIAL_FORM_DATA,
      quotationDate: formatBusinessDate(),
      validUntil: getDefaultValidUntil(),
      items: [],
    });
    resetStagingItem();
  };

  const openCreate = () => {
    resetAllForm();
    setShowQuotationForm(true);
  };

  React.useImperativeHandle(ref, () => ({
    openCreate,
    openList: () => setShowQuotationForm(false),
    refresh: loadData,
  }));

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (productSearchContainerRef.current && !productSearchContainerRef.current.contains(e.target)) {
        setShowProductDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);
  // Global F2 keyboard shortcut to focus product search bar
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      // Do not intercept if inspection modal or status/removal dialogs are open
      if (selectedQuotation || statusChangeDialog || removalDialog) {
        return;
      }

      if (e.key === 'F2') {
        e.preventDefault();
        if (!showQuotationForm) {
          setShowQuotationForm(true);
          setTimeout(() => {
            productSearchInputRef.current?.focus();
            productSearchInputRef.current?.select();
            setShowProductDropdown(true);
            setHighlightedIndex(0);
          }, 80);
        } else {
          productSearchInputRef.current?.focus();
          productSearchInputRef.current?.select();
          setShowProductDropdown(true);
          setHighlightedIndex(0);
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [showQuotationForm, selectedQuotation, statusChangeDialog, removalDialog]);


  useEffect(() => {
    loadData();
  }, []);

  const extractList = (res) => {
    if (Array.isArray(res)) return res;
    if (Array.isArray(res?.data)) return res.data;
    if (Array.isArray(res?.data?.content)) return res.data.content;
    if (Array.isArray(res?.content)) return res.content;
    if (Array.isArray(res?.data?.data?.content)) return res.data.data.content;
    if (Array.isArray(res?.data?.data)) return res.data.data;
    return [];
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [quotRes, custRes, prodRes, balRes] = await Promise.all([
        quotationApi.search({ size: 200 }).catch((err) => {
          console.warn('Failed to load quotations search:', err);
          return { data: { content: [] } };
        }),
        customerApi.getActive().catch(() => ({ data: [] })),
        productApi.searchActive('').catch(() => ({ data: [] })),
        inventoryApi.getBalances({ size: 1000 }).catch(() => ({ data: [] })),
      ]);

      const qList = extractList(quotRes);
      const cList = extractList(custRes);
      const pList = extractList(prodRes);
      const bList = extractList(balRes);

      setQuotations(qList);
      setCustomers(cList);
      setProducts(pList);
      setStockBalances(bList);
    } catch (err) {
      console.error('Failed to load quotation data:', err);
      addToast('Failed to load quotations: ' + (err.response?.data?.message || err.message), 'error');
    } finally {
      setLoading(false);
    }
  };

  // Build stock balance map by product ID
  const stockMap = useMemo(() => {
    const map = {};
    stockBalances.forEach((b) => {
      const pid = b.productId ?? b.product?.id;
      if (pid != null) {
        const qty = Number(b.availableQuantity ?? b.quantity ?? 0);
        map[pid] = (map[pid] || 0) + Math.max(0, qty);
      }
    });
    return map;
  }, [stockBalances]);

  // Total available stock helper for a product across all warehouses
  const getProductAvailableStock = (prod) => {
    if (!prod) return 0;
    if (stockMap[prod.id] !== undefined) {
      return stockMap[prod.id];
    }
    return Number(prod.availableQuantity ?? prod.stockQuantity ?? 0);
  };

  // Filtered products for search
  const filteredProducts = useMemo(() => {
    const isStagedProduct = stagingItem.productId && stagingItem.productName && productQuery === stagingItem.productName;
    const query = (isStagedProduct ? '' : productQuery).trim().toLowerCase();
    if (!query) return products;
    return products.filter((p) => {
      const sku = (p.sku || '').toLowerCase();
      const name = (p.name || '').toLowerCase();
      const barcode = (p.barcode || '').toLowerCase();
      return sku.includes(query) || name.includes(query) || barcode.includes(query);
    });
  }, [products, productQuery, stagingItem.productId, stagingItem.productName]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [productQuery]);

  // Select product for staging
  const selectProductForStaging = (product) => {
    setProductQuery(product.name);
    setShowProductDropdown(false);

    const unitPrice = Number(product.sellingPrice || 0);
    const costPrice = product.costPrice != null ? Number(product.costPrice) : null;
    const stock = getProductAvailableStock(product);
    const qty = stagingItem.quantity > 0 ? stagingItem.quantity : 1;
    const gross = qty * unitPrice;
    const discAmt =
      stagingItem.discountRate > 0 ? (gross * stagingItem.discountRate) / 100 : stagingItem.discountAmount;
    const lineTotal = Math.max(0, gross - discAmt);

    setStagingItem((prev) => ({
      ...prev,
      productId: product.id,
      productCode: product.sku || '',
      productName: product.name,
      unitOfMeasure: product.unitOfMeasure || 'PCS',
      quantity: qty,
      unitPrice: unitPrice,
      currentSellingPrice: unitPrice,
      costPrice: costPrice,
      currentQuantity: stock,
      discountAmount: Number(discAmt.toFixed(2)),
      lineTotal: Number(lineTotal.toFixed(2)),
    }));

    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 60);
  };

  // Keyboard navigation for product dropdown
  const handleProductSearchKeyDown = (e) => {
    if (!showProductDropdown && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setShowProductDropdown(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.min(filteredProducts.length - 1, prev + 1);
        const rowEl = dropdownListRef.current?.children[next];
        rowEl?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = Math.max(0, prev - 1);
        const rowEl = dropdownListRef.current?.children[next];
        rowEl?.scrollIntoView({ block: 'nearest' });
        return next;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const prodToSelect = filteredProducts[highlightedIndex] || filteredProducts[0];
      if (prodToSelect) {
        selectProductForStaging(prodToSelect);
      } else if (stagingItem.productId) {
        setShowProductDropdown(false);
        qtyInputRef.current?.focus();
        qtyInputRef.current?.select();
      }
    } else if (e.key === 'Escape') {
      setShowProductDropdown(false);
    }
  };

  // Staging change handlers
  const handleStagingChange = (field, val) => {
    setStagingItem((prev) => {
      const updated = { ...prev, [field]: val };
      const qty = field === 'quantity' ? Number(val || 0) : Number(prev.quantity || 0);
      const price = field === 'unitPrice' ? Number(val || 0) : Number(prev.unitPrice || 0);
      const gross = qty * price;

      let discRate = prev.discountRate;
      let discAmt = prev.discountAmount;

      if (field === 'discountRate') {
        const num = val === '' ? 0 : Number(val || 0);
        // Hard limit discount to 20% max even if user types or pastes more
        discRate = Math.min(20, Math.max(0, isNaN(num) ? 0 : num));
        discAmt = (gross * discRate) / 100;
      } else if (field === 'discountAmount') {
        discAmt = Number(val || 0);
        discRate = gross > 0 ? (discAmt / gross) * 100 : 0;
        if (discRate > 20) {
          discRate = 20;
          discAmt = (gross * 20) / 100;
        }
      } else {
        if (discRate > 20) {
          discRate = 20;
        }
        discAmt = (gross * Number(discRate || 0)) / 100;
      }

      const total = Math.max(0, gross - discAmt);

      return {
        ...updated,
        quantity: qty,
        unitPrice: price,
        discountRate: val === '' && field === 'discountRate' ? '' : Number(discRate.toFixed(2)),
        discountAmount: Number(discAmt.toFixed(2)),
        lineTotal: Number(total.toFixed(2)),
      };
    });
  };

  // Add / Update item in quotation table
  const handleAddItemToQuotation = () => {
    if (!stagingItem.productId && !stagingItem.productName) {
      addToast('Please search and select a product first', 'warning');
      productSearchInputRef.current?.focus();
      productSearchInputRef.current?.select();
      setShowProductDropdown(true);
      return;
    }
    if (stagingItem.quantity <= 0) {
      addToast('Quantity must be greater than 0', 'warning');
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
      return;
    }

    const discRate = Math.min(20, Math.max(0, Number(stagingItem.discountRate || 0)));
    const qty = stagingItem.quantity;
    const price = stagingItem.unitPrice;
    const gross = qty * price;
    const discAmt = Number(((gross * discRate) / 100).toFixed(2));
    const lineTotal = Number(Math.max(0, gross - discAmt).toFixed(2));

    const newItem = {
      productId: stagingItem.productId || null,
      productSku: stagingItem.productCode || '—',
      productName: stagingItem.productName || 'Quoted Product',
      quantity: qty,
      unitPrice: price,
      discountRate: discRate,
      discountAmount: discAmt,
      totalPrice: lineTotal,
    };

    setFormData((prev) => {
      const items = [...prev.items];
      if (editingLineIndex !== null) {
        items[editingLineIndex] = newItem;
      } else {
        const existingIdx = items.findIndex((it) => it.productId && it.productId === newItem.productId);
        if (existingIdx >= 0) {
          const existing = items[existingIdx];
          const newQty = existing.quantity + newItem.quantity;
          const gross = newQty * newItem.unitPrice;
          const safeRate = Math.min(20, Math.max(0, Number(newItem.discountRate || 0)));
          const disc = (gross * safeRate) / 100;
          items[existingIdx] = {
            ...existing,
            quantity: newQty,
            unitPrice: newItem.unitPrice,
            discountRate: safeRate,
            discountAmount: Number(disc.toFixed(2)),
            totalPrice: Number(Math.max(0, gross - disc).toFixed(2)),
          };
        } else {
          items.push(newItem);
        }
      }
      return { ...prev, items };
    });

    addToast(editingLineIndex !== null ? 'Line item updated' : 'Product added to table', 'success');
    resetStagingItem();
    setTimeout(() => {
      productSearchInputRef.current?.focus();
      productSearchInputRef.current?.select();
    }, 60);
  };

  const handleEditItem = (index) => {
    const item = formData.items[index];
    if (!item) return;
    setEditingLineIndex(index);
    const prod = products.find((p) => p.id === item.productId);
    const stock = prod ? getProductAvailableStock(prod) : 0;
    setStagingItem({
      productId: item.productId || '',
      productCode: item.productSku || '',
      productName: item.productName || '',
      unitOfMeasure: 'PCS',
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      currentSellingPrice: item.unitPrice,
      costPrice: null,
      currentQuantity: stock,
      stockLoading: false,
      discountRate: item.discountRate || 0,
      discountAmount: item.discountAmount || 0,
      lineTotal: item.totalPrice,
    });
    setProductQuery(item.productName || '');
    setTimeout(() => {
      qtyInputRef.current?.focus();
      qtyInputRef.current?.select();
    }, 60);
  };

  // Customer selection
  const handleCustomerChange = (customerId) => {
    const cust = customers.find((c) => String(c.id) === String(customerId));
    setFormData((prev) => ({
      ...prev,
      customerId: customerId || '',
      customerName: cust ? cust.name : prev.customerName,
      customerPhone: cust ? cust.phone : prev.customerPhone,
      customerEmail: cust ? cust.email : prev.customerEmail,
      customerAddress: cust ? cust.address : prev.customerAddress,
    }));
  };

  const handleSelectCustomer = (customer) => {
    if (customer) {
      setFormData((prev) => ({
        ...prev,
        customerId: customer.id,
        customerName: customer.name,
        customerPhone: customer.phone || '',
        customerEmail: customer.email || '',
        customerAddress: customer.address || '',
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        customerId: '',
      }));
    }
  };

  const handleCustomerTextChange = (text) => {
    setFormData((prev) => ({
      ...prev,
      customerId: '',
      customerName: text,
      customerPhone: '',
      customerEmail: '',
      customerAddress: '',
    }));
  };

  const handleSaveNewCustomer = (custData) => {
    setCustomerSaveError('');
    const name = (custData.name || '').trim();
    if (!name) {
      setCustomerSaveError('Customer name is required');
      return false;
    }
    const phone = (custData.phone || '').trim();
    const email = (custData.email || '').trim();
    const address = (custData.address || '').trim();

    // Temporary / walk-in customer for quotation billing only (not stored in customer master table)
    setFormData((prev) => ({
      ...prev,
      customerId: '',
      customerName: name,
      customerPhone: phone,
      customerEmail: email,
      customerAddress: address,
    }));

    addToast(`Walk-in customer "${name}" applied to quotation`, 'success');
    setShowAddCustomerModal(false);
    return true;
  };

  // Calculations for total cards
  const totals = useMemo(() => {
    const subtotal = formData.items.reduce((acc, it) => acc + it.quantity * it.unitPrice, 0);
    const discountAmount = formData.items.reduce((acc, it) => acc + Number(it.discountAmount || 0), 0);
    const netTotal = Math.max(0, subtotal - discountAmount);
    const totalUnits = formData.items.reduce((acc, it) => acc + Number(it.quantity || 0), 0);
    return {
      subtotal,
      discountAmount,
      netTotal,
      totalUnits,
    };
  }, [formData.items]);

  // Check if at least one text field has been filled (enables drafting)
  const canSaveDraft = Boolean(
    (formData.customerName && formData.customerName.trim()) ||
    formData.customerId ||
    (formData.customerPhone && formData.customerPhone.trim()) ||
    (formData.customerEmail && formData.customerEmail.trim()) ||
    (formData.notes && formData.notes.trim()) ||
    (formData.terms && formData.terms.trim()) ||
    formData.items.length > 0 ||
    (productQuery && productQuery.trim()) ||
    stagingItem.productId ||
    (stagingItem.productName && stagingItem.productName.trim())
  );

  // Save Quotation (Create or Draft)
  const handleSaveQuotation = async (status = 'CREATED') => {
    const isDraft = status === 'DRAFT';

    if (!isDraft) {
      if (!formData.customerId && !formData.customerName.trim()) {
        addToast('Please enter or select a customer name', 'warning');
        return;
      }
      if (formData.items.length === 0) {
        addToast('Please add at least one line item to the quotation', 'warning');
        return;
      }
    } else {
      // For draft: allow drafting when at least one text field has input
      if (!canSaveDraft) {
        addToast('Please fill at least one text field to save as draft', 'warning');
        return;
      }
    }

    try {
      setSaving(true);
      let itemsToSave = formData.items.map((it) => {
        const safeRate = Math.min(20, Math.max(0, Number(it.discountRate || 0)));
        const gross = it.quantity * it.unitPrice;
        const discAmt = Number(((gross * safeRate) / 100).toFixed(2));
        return {
          productId: it.productId ? Number(it.productId) : null,
          productSku: it.productSku,
          productName: it.productName,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          discountRate: safeRate,
          discountAmount: discAmt,
          totalPrice: Number(Math.max(0, gross - discAmt).toFixed(2)),
        };
      });

      // If drafting with no table items yet but product staging has input, include it in draft
      if (isDraft && itemsToSave.length === 0 && (stagingItem.productId || stagingItem.productName)) {
        const safeRate = Math.min(20, Math.max(0, Number(stagingItem.discountRate || 0)));
        const qty = stagingItem.quantity || 1;
        const price = stagingItem.unitPrice || 0;
        const gross = qty * price;
        const discAmt = Number(((gross * safeRate) / 100).toFixed(2));
        itemsToSave.push({
          productId: stagingItem.productId ? Number(stagingItem.productId) : null,
          productSku: stagingItem.productCode || '—',
          productName: stagingItem.productName || 'Quoted Product',
          quantity: qty,
          unitPrice: price,
          discountRate: safeRate,
          discountAmount: discAmt,
          totalPrice: Number(Math.max(0, gross - discAmt).toFixed(2)),
        });
      }

      const payload = {
        customerId: formData.customerId && !String(formData.customerId).startsWith('walkin-') && !isNaN(Number(formData.customerId))
          ? Number(formData.customerId)
          : null,
        customerName: formData.customerName.trim() || (isDraft ? 'Draft Customer' : 'Walk-in Customer'),
        customerPhone: formData.customerPhone || null,
        customerEmail: formData.customerEmail || null,
        customerAddress: formData.customerAddress || null,
        quotationDate: formData.quotationDate || formatBusinessDate(),
        validUntil: formData.validUntil
          ? (formData.validUntil.includes('T') ? formData.validUntil : `${formData.validUntil}T23:59:59`)
          : null,
        discountAmount: totals.discountAmount,
        totalAmount: totals.netTotal,
        status: status,
        notes: formData.notes || null,
        terms: formData.terms || null,
        items: itemsToSave,
      };

      if (editingQuotationId) {
        await quotationApi.update(editingQuotationId, payload);
        addToast(
          isDraft ? 'Quotation draft updated successfully!' : 'Quotation updated successfully!',
          'success'
        );
      } else {
        const res = await quotationApi.create(payload);
        const created = res.data?.data || res.data;
        addToast(
          isDraft
            ? `Quotation draft ${created.quotationNumber || created.quotationNo || ''} saved successfully!`
            : `Quotation ${created.quotationNumber || created.quotationNo || ''} created successfully!`,
          'success'
        );
      }

      setShowQuotationForm(false);
      resetAllForm();
      await loadData();
    } catch (err) {
      console.error('Failed to save quotation:', err);
      addToast(err.response?.data?.message || 'Failed to save quotation', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Edit existing quotation
  const handleEditQuotation = (quotation) => {
    if (quotation.status === 'CANCELLED' || quotation.status === 'CONVERTED') {
      addToast(`Cannot edit a ${quotation.status.toLowerCase()} quotation`, 'warning');
      return;
    }
    setEditingQuotationId(quotation.id);
    setEditingQuotationStatus(quotation.status);
    setFormData({
      quotationNumber: quotation.quotationNumber || quotation.quotationNo || '',
      quotationDate: quotation.quotationDate || quotation.date || formatBusinessDate(),
      validUntil: toDateOnly(quotation.validUntil),
      customerId: quotation.customerId || '',
      customerName: quotation.customerName || '',
      customerPhone: quotation.customerPhone || '',
      customerEmail: quotation.customerEmail || '',
      status: quotation.status || 'CREATED',
      notes: quotation.notes || '',
      terms: quotation.terms || '',
      items: (quotation.items || []).map((it) => ({
        productId: it.productId,
        productSku: it.productSku || '—',
        productName: it.productName || 'Quoted Item',
        quantity: it.quantity || 1,
        unitPrice: Number(it.unitPrice || 0),
        discountRate: Number(it.discountRate || 0),
        discountAmount: Number(it.discountAmount || 0),
        totalPrice: Number(it.totalPrice || it.quantity * it.unitPrice),
      })),
    });
    resetStagingItem();
    setSelectedQuotation(null);
    setShowQuotationForm(true);
  };

  // Cancel Quotation with mandatory reason
  const handleCancelQuotation = (quotation) => {
    if (quotation.status === 'CANCELLED') {
      addToast('Quotation is already cancelled', 'info');
      return;
    }
    if (quotation.status === 'CONVERTED') {
      addToast('Cannot cancel quotation that has already been converted to an invoice', 'warning');
      return;
    }

    requestStatusChange({
      type: 'Quotation',
      number: quotation.quotationNumber || quotation.quotationNo,
      title: `Cancel Quotation #${quotation.quotationNumber || quotation.quotationNo || quotation.id}`,
      confirmLabel: 'Cancel Quotation',
      current: quotation.status,
      target: 'CANCELLED',
      zIndex: 2000,
      description: 'Enter the reason for cancelling this quotation. This will be permanently recorded in the audit log.',
      onConfirm: async (reason) => {
        await quotationApi.cancel(quotation.id, { reason });
        addToast(`Quotation ${quotation.quotationNumber || quotation.quotationNo} has been cancelled`, 'success');
        setSelectedQuotation(null);
        await loadData();
      },
    });
  };

  // Filtered quotations for directory
  const filteredQuotations = useMemo(() => {
    const list = Array.isArray(quotations) ? quotations : [];
    return list.filter((q) => {
      const qStatus = (q.status || '').toUpperCase();
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'CREATED') {
          if (qStatus !== 'CREATED' && qStatus !== 'PENDING' && qStatus !== 'ACCEPTED') return false;
        } else if (statusFilter === 'DRAFT') {
          if (qStatus !== 'DRAFT') return false;
        } else if (statusFilter === 'CANCELLED') {
          if (qStatus !== 'CANCELLED') return false;
        } else if (qStatus !== statusFilter) {
          return false;
        }
      }
      const dateVal = q.quotationDate || q.date;
      if (fromDate && toDate && dateVal && !matchesDateRange(dateVal, fromDate, toDate)) return false;
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const number = (q.quotationNumber || q.quotationNo || '').toLowerCase();
        const cust = (q.customerName || '').toLowerCase();
        const phone = (q.customerPhone || '').toLowerCase();
        const customerObj = customers.find((c) => c.id === q.customerId);
        const addr = (q.customerAddress || q.address || customerObj?.address || '').toLowerCase();
        return number.includes(query) || cust.includes(query) || phone.includes(query) || addr.includes(query);
      }
      return true;
    });
  }, [quotations, statusFilter, fromDate, toDate, searchTerm, customers]);

  // A4 print single quotation (Invoice-style corporate quotation bill)
  const handlePrintQuotation = (qt) => {
    printQuotationDocument(qt);
  };

  // A4 print directory
  const handlePrintDirectory = () => {
    printA4Report({
      title: 'Quotations Directory',
      metaItems: [
        { label: 'Total Quotations', value: String(filteredQuotations.length) },
        { label: 'Filter', value: statusFilter },
        { label: 'Date', value: new Date().toLocaleDateString() },
      ],
      columns: [
        { header: 'Quotation #', accessor: 'quotationNumber', align: 'left' },
        { header: 'Customer', accessor: 'customerName', align: 'left' },
        { header: 'Total (LKR)', accessor: 'totalAmount', align: 'right' },
        { header: 'Date', accessor: 'date', align: 'center' },
        { header: 'Valid Until', accessor: 'validUntil', align: 'center' },
        { header: 'Status', accessor: 'status', align: 'center' },
      ],
      data: filteredQuotations.map((q) => {
        const customerObj = customers.find((c) => c.id === q.customerId);
        const addr = q.customerAddress || q.address || customerObj?.address;
        const name = q.customerName || 'Walk-in';
        return {
          quotationNumber: q.quotationNumber || q.quotationNo,
          customerName: addr ? `${name} — ${addr}` : name,
          date: q.quotationDate || q.date || '—',
          validUntil: formatDateTime(q.validUntil),
          status: q.status,
          totalAmount: Number(q.totalAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 }),
        };
      }),
    });
  };

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'hidden' }}>
      {!showQuotationForm ? (
        <>
          {/* Quotation Directory Toolbar */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '10px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flexWrap: 'nowrap',
              flexShrink: 0,
            }}
          >
            {/* Search Input */}
            <div style={{ position: 'relative', flex: 1, minWidth: '180px' }}>
              <Search
                size={17}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '11px',
                  color: '#94a3b8',
                  pointerEvents: 'none',
                }}
              />
              <input
                className="erp-field"
                type="text"
                placeholder="Search quotations by quotation # or customer name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: '100%',
                  height: '38px',
                  padding: '0 32px 0 38px',
                  border: '1px solid #cbd5e1',
                  outline: 'none',
                  backgroundColor: '#ffffff',
                  color: '#0f172a',
                  boxSizing: 'border-box',
                }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '10px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#94a3b8',
                    padding: '2px',
                  }}
                  title="Clear search text"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <button
              type="button"
              className="erp-button erp-button-primary quotation-toolbar-create"
              disabled={!canManage}
              onClick={openCreate}
            >
              <Plus size={15} />
              New Quotation
            </button>

            {/* Date Range, Status Filter & Actions */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'nowrap' }}>
              <DateRangePicker
                from={fromDate}
                to={toDate}
                onChange={(from, to) => {
                  setFromDate(from);
                  setToDate(to);
                }}
                documentType="Quotations"
                placeholder="Date Range"
              />

              <FilterSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter quotations by status"
                style={{ width: '140px' }}
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="CREATED">Created</option>
                <option value="CANCELLED">Cancelled</option>
              </FilterSelect>

              {(searchTerm || statusFilter !== 'ALL' || fromDate || toDate) && (
                <button
                  className="erp-button"
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('ALL');
                    setFromDate('');
                    setToDate('');
                  }}
                  style={{
                    height: '38px',
                    padding: '0 12px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#f1f5f9',
                    color: '#64748b',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                  title="Reset filters"
                >
                  <RotateCcw size={13} /> Reset
                </button>
              )}

              <button
                type="button"
                onClick={handlePrintDirectory}
                style={{
                  height: '38px',
                  width: '38px',
                  minWidth: '38px',
                  padding: 0,
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#334155',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
                title="Print Quotations Directory (A4)"
                aria-label="Print Quotations Directory (A4)"
              >
                <Printer size={15} />
              </button>

              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                style={{
                  height: '38px',
                  width: '38px',
                  minWidth: '38px',
                  padding: 0,
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  color: '#334155',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
                title="Refresh records"
                aria-label="Refresh records"
              >
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Directory Table */}
          <div
            className="erp-table-frame"
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              overflow: 'hidden',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div className="erp-table-scroll" style={{ width: '100%', maxWidth: '100%', overflowY: 'auto', overflowX: 'auto', flex: 1, minHeight: 0 }}>
              <table
                className={`erp-table${!loading && !filteredQuotations.length ? ' sales-table-is-empty' : ''}`}
                style={{ width: '100%', minWidth: '840px', borderCollapse: 'collapse', textAlign: 'left' }}
              >
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#fafbfc' }}>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>QUOTATION NUMBER</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>CUSTOMER</th>
                    <th className="erp-table-heading onhold-money" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>PRODUCTS</th>
                    <th className="erp-table-heading onhold-money" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>VALUES</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>DATE</th>
                    <th className="erp-table-heading" style={{ position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>VALID UNTIL</th>
                    <th className="erp-table-heading" style={{ textAlign: 'center', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>STATUS</th>
                    <th className="erp-table-heading erp-table-actions" style={{ textAlign: 'right', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid #e2e8f0' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td className="erp-table-cell" colSpan={8} style={{ textAlign: 'center', color: '#64748b' }}>
                        Loading quotation records...
                      </td>
                    </tr>
                  ) : filteredQuotations.length === 0 ? (
                    <SalesTableEmptyState
                      colSpan={8}
                      title={quotations.length ? 'No Quotations Match Your Filters' : 'No Quotations Found'}
                      description={
                        quotations.length
                          ? 'Try a different search or clear the filters to see more quotations.'
                          : 'Click + New Quotation to prepare a quotation for a customer.'
                      }
                    />
                  ) : (
                    filteredQuotations.map((qt) => {
                      const displayStatus =
                        qt.status === 'PENDING' || qt.status === 'ACCEPTED' ? 'CREATED' : qt.status;
                      const isDraft = qt.status === 'DRAFT';
                      const isCancelled = qt.status === 'CANCELLED';
                      const isConverted = qt.status === 'CONVERTED';

                      return (
                        <tr
                          key={qt.id}
                          onClick={() => setSelectedQuotation(qt)}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            cursor: 'pointer',
                            transition: 'background-color 0.1s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                        >
                          <td className="erp-table-cell erp-table-code" style={{ fontWeight: 700, color: '#0284c7', fontFamily: 'monospace' }}>
                            {qt.quotationNumber || qt.quotationNo}
                          </td>
                          <td className="erp-table-cell" style={{ color: '#0f172a' }}>
                            {(() => {
                              const customerObj = customers.find((c) => c.id === qt.customerId);
                              const addr = qt.customerAddress || qt.address || customerObj?.address;
                              return (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{qt.customerName || 'Walk-in'}</span>
                                  {addr && (
                                    <small
                                      className="quotation-customer-address-sub"
                                      style={{
                                        fontSize: '11px',
                                        fontWeight: 400,
                                        color: '#64748b',
                                        lineHeight: 1.25,
                                        overflowWrap: 'anywhere',
                                        display: 'block',
                                      }}
                                    >
                                      {addr}
                                    </small>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="erp-table-cell onhold-money" style={{ textAlign: 'right', color: '#475569' }}>
                            {qt.items?.length || 0}
                          </td>
                          <td className="erp-table-cell onhold-money onhold-bill-total" style={{ textAlign: 'right' }}>
                            LKR {Number(qt.totalAmount || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="erp-table-cell" style={{ color: '#64748b' }}>
                            {qt.quotationDate || qt.date || '—'}
                          </td>
                          <td className="erp-table-cell" style={{ color: '#64748b' }}>
                            {formatDateTime(qt.validUntil)}
                          </td>
                          <td className="erp-table-cell" style={{ textAlign: 'center' }}>
                            <StatusBadge status={displayStatus} />
                          </td>
                          <td className="erp-table-cell erp-table-actions" style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                              {canManage && !isCancelled && !isConverted && (
                                <button
                                  type="button"
                                  className="erp-table-icon-action"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEditQuotation(qt);
                                  }}
                                  title="Edit quotation"
                                  aria-label="Edit quotation"
                                >
                                  <Edit2 size={13} />
                                </button>
                              )}

                              <button
                                type="button"
                                className="erp-table-icon-action"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePrintQuotation(qt);
                                }}
                                title="Print quotation PDF"
                                aria-label="Print quotation PDF"
                              >
                                <Printer size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Workstation: Customer -> Valid Until (Date & Time) -> Product Search (POS Dropdown) -> SPP -> Quoted Qty -> Discount -> Line Total -> Add to Table */
        <div className="quotation-page grn-page">
          <div className="quotation-page-content grn-page-content">
            {/* Header */}
            <div
              style={{
                padding: '12px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#ffffff',
                flexShrink: 0,
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    backgroundColor: '#e0f2fe',
                    color: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <FileText size={20} />
                </div>
                <div>
                  <h2 className="erp-dialog-title" style={{ color: '#0f172a', margin: 0 }}>
                    {editingQuotationId
                      ? `Edit Customer Quotation — ${formData.quotationNumber || 'Draft'}`
                      : 'New Customer Quotation'}
                  </h2>
                  <p style={{ fontSize: 'var(--erp-text-small)', color: '#64748b', margin: '1px 0 0 0' }}>
                    Customer quotation workstation — Customer details, validity, POS inventory search, SPP pricing & line items
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {editingQuotationStatus && (
                  <StatusBadge status={editingQuotationStatus === 'PENDING' ? 'CREATED' : editingQuotationStatus} />
                )}
                <button
                  type="button"
                  onClick={() => setShowQuotationForm(false)}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#64748b',
                  }}
                  title="Close workstation"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Workstation Body */}
            <div className="quotation-form-body grn-form-body">
              <div className="quotation-form-content grn-form-content">
                <div className="quotation-workspace grn-workspace">
                  {/* Left Workstation: Form Flow */}
                  <div
                    className="quotation-entry"
                    style={{
                      padding: '8px 12px',
                      borderRadius: '10px',
                      background: '#f5f9ff',
                      border: '1px solid #dbeafe',
                      boxShadow: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px', overflow: 'visible', minHeight: 0,
                    }}
                  >
                    {/* 1. Customer & Validity Section */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #dbeafe', paddingBottom: '4px' }}>
                        <span style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 700, color: '#1e3a8a', letterSpacing: '0.04em' }}>
                          1. Customer & Validity
                        </span>
                      </div>

                      <div className="quotation-customer-validity-row">
                        <div className="quotation-field-col">
                          <div className="quotation-label-row">
                            <label htmlFor="quotation-customer-input" className="quotation-col-label">
                              Customer Name *
                            </label>
                            <button
                              type="button"
                              className="sales-return-add-reason quotation-add-customer-btn"
                              aria-label="Add customer"
                              onClick={() => {
                                setCustomerSaveError('');
                                setShowAddCustomerModal(true);
                              }}
                            >
                              <Plus size={12} /> Add Customer
                            </button>
                          </div>
                          <CustomerSearch
                            id="quotation-customer-input"
                            className="quotation-customer-search"
                            compactResults
                            customers={customers}
                            value={formData.customerId}
                            customerName={formData.customerName}
                            allowCustom={true}
                            onChange={handleCustomerChange}
                            onSelectCustomer={handleSelectCustomer}
                            onTextChange={handleCustomerTextChange}
                            label=""
                            ariaLabel="Customer Name"
                            placeholder="Search or type customer name (e.g. Walk-in)..."
                            showAddress={true}
                            showContactDetails={false}
                            addressPosition="right"
                          />
                        </div>

                        <div className="quotation-field-col quotation-validity-col">
                          <div className="quotation-label-row">
                            <label className="quotation-col-label" title="Valid Until">
                              Valid Until *
                            </label>
                          </div>
                          <DatePicker
                            value={formData.validUntil}
                            onChange={(val) => setFormData((prev) => ({ ...prev, validUntil: val }))}
                            placeholder="Valid date"
                            ariaLabel="Valid Until"
                            className="quotation-validity-input"
                            shortYear
                            required
                          />
                        </div>
                      </div>

                      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#475569' }}>
                        Remarks / Payment Terms
                        <textarea
                          className="erp-field"
                          name="notes"
                          maxLength={5000}
                          rows={3}
                          placeholder="Quotation notes, warranty terms, delivery timeline..."
                          value={formData.notes}
                          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                          style={{ height: 'calc(54px + 0.5cm)', minHeight: 'calc(48px + 0.5cm)', maxHeight: 'calc(75px + 0.5cm)', resize: 'none', padding: '6px 8px', boxSizing: 'border-box', background: '#ffffff', fontSize: 'var(--erp-text-caption)' }}
                        />
                      </label>
                    </div>

                    {/* 2. Product Search & Intake Section */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '4px', borderTop: '1px solid #dbeafe' }}>
                      <div className="quotation-search-header" style={{ borderBottom: '1px solid #dbeafe', paddingBottom: '4px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 700, color: '#1e3a8a', letterSpacing: '0.04em' }}>
                          2. Product Search & Pricing
                        </span>
                      </div>

                      {/* Product Search Bar */}
                      <div ref={productSearchContainerRef} className="quotation-search-wrapper">
                        <div className="quotation-search-bar">
                          <Search size={16} className="quotation-search-icon" />
                          <input
                            ref={productSearchInputRef}
                            type="text"
                            placeholder="Search product code, name, or barcode..."
                            value={productQuery}
                            onFocus={(e) => {
                              setShowProductDropdown(true);
                              e.target.select();
                            }}
                            onClick={(e) => {
                              setShowProductDropdown(true);
                              e.target.select();
                            }}
                            onChange={(e) => {
                              setProductQuery(e.target.value);
                              setShowProductDropdown(true);
                            }}
                            onKeyDown={handleProductSearchKeyDown}
                            aria-label="Search product with available stock"
                            aria-expanded={showProductDropdown}
                            role="combobox"
                          />
                          {productQuery && (
                            <button
                              type="button"
                              className="quotation-search-clear"
                              onClick={() => {
                                setProductQuery('');
                                resetStagingItem();
                                setShowProductDropdown(true);
                                productSearchInputRef.current?.focus();
                              }}
                              title="Clear product search"
                            >
                              <X size={15} />
                            </button>
                          )}
                        </div>

                        {/* Dropdown like POS inventory list rows */}
                        {showProductDropdown && (
                          <div ref={dropdownListRef} className="quotation-pos-dropdown" role="listbox">
                            {filteredProducts.slice(0, 50).map((p, idx) => {
                              const totalStock = getProductAvailableStock(p);
                              const isOutOfStock = totalStock <= 0;
                              const isLowStock = totalStock > 0 && totalStock <= (p.minStockLevel || 5);
                              const isSelected = stagingItem.productId === p.id;
                              const isHighlighted = idx === highlightedIndex;

                              return (
                                <div
                                  key={p.id}
                                  role="option"
                                  aria-selected={isSelected}
                                  className={`quotation-pos-row ${isHighlighted ? 'highlighted' : ''} ${isSelected ? 'selected' : ''}`}
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    selectProductForStaging(p);
                                  }}
                                  onMouseEnter={() => setHighlightedIndex(idx)}
                                >
                                  {/* Left details */}
                                  <div className="quotation-pos-row-details">
                                    <div className="quotation-pos-row-title">
                                      <span className="quotation-pos-row-name">{p.name}</span>
                                    </div>
                                    <div className="quotation-pos-row-meta">
                                      <span className="quotation-pos-row-sku">{p.sku}</span>
                                      {p.brandName && <span>• {p.brandName}</span>}
                                      {p.categoryName && <span>• {p.categoryName}</span>}
                                    </div>
                                  </div>

                                  {/* Right stock & price */}
                                  <div className="quotation-pos-row-pricing">
                                    <div className="quotation-pos-row-price">
                                      Rs. {Number(p.sellingPrice || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </div>
                                    <div className="quotation-pos-row-stock">
                                      <StatusBadge
                                        status={isOutOfStock ? 'OUT_OF_STOCK' : isLowStock ? 'LOW_STOCK' : 'IN_STOCK'}
                                        label={
                                          isOutOfStock
                                            ? 'Out of Stock (0)'
                                            : isLowStock
                                            ? `Low Stock (${totalStock})`
                                            : `In Stock (${totalStock})`
                                        }
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                            {filteredProducts.length === 0 && (
                              <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', fontSize: 'var(--erp-text-small)' }}>
                                No products found matching &ldquo;{productQuery}&rdquo;
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Product Summary Card: Code -> Unit Price -> Qty Available (Always visible to prevent layout shift) */}
                      <div className="quotation-product-summary" aria-live="polite">
                        <div>
                          <span>Product Code</span>
                          <strong style={{ fontFamily: 'monospace', color: stagingItem.productId ? '#0284c7' : '#94a3b8' }}>
                            {stagingItem.productId ? (stagingItem.productCode || '—') : '—'}
                          </strong>
                        </div>
                        <div>
                          <span>Unit Price</span>
                          <strong style={{ color: stagingItem.productId ? '#0f172a' : '#94a3b8' }}>
                            {stagingItem.productId
                              ? `Rs. ${Number(stagingItem.unitPrice ?? stagingItem.currentSellingPrice ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : 'Rs. 0.00'}
                          </strong>
                        </div>
                        <div>
                          <span>Qty Available</span>
                          <strong
                            style={{
                              color: !stagingItem.productId
                                ? '#94a3b8'
                                : (stagingItem.currentQuantity ?? 0) <= 0
                                ? '#e11d48'
                                : '#0369a1',
                            }}
                          >
                            {stagingItem.productId
                              ? `${stagingItem.currentQuantity ?? 0} ${stagingItem.unitOfMeasure || 'PCS'}`
                              : '0'}
                          </strong>
                        </div>
                      </div>

                      {/* 3. User Inputs: Quoted Qty & Discount % on the same line */}
                      <div className="quotation-line-fields">
                        <input type="hidden" name="unitPrice" value={stagingItem.unitPrice} readOnly />
                        <label>
                          Quoted Qty *
                          <input
                            ref={qtyInputRef}
                            name="quantity"
                            className="erp-field"
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            onFocus={(e) => e.target.select()}
                            value={stagingItem.quantity}
                            onChange={(e) => handleStagingChange('quantity', readNumericInput(e))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                discountInputRef.current?.focus();
                                discountInputRef.current?.select();
                              }
                            }}
                            placeholder="Qty"
                            disabled={!stagingItem.productId && !stagingItem.productName}
                          />
                        </label>

                        <label>
                          Discount %
                          <input
                            ref={discountInputRef}
                            className="erp-field"
                            type="number"
                            min="0"
                            max="20"
                            step="0.1"
                            inputMode="decimal"
                            onFocus={(e) => e.target.select()}
                            value={stagingItem.discountRate}
                            onChange={(e) => {
                              const raw = readNumericInput(e);
                              if (raw === '') {
                                handleStagingChange('discountRate', '');
                              } else {
                                const num = Number(raw);
                                const clamped = isNaN(num) ? 0 : Math.min(20, Math.max(0, num));
                                handleStagingChange('discountRate', clamped);
                              }
                            }}
                            onBlur={() => {
                              if (stagingItem.discountRate === '' || isNaN(Number(stagingItem.discountRate))) {
                                handleStagingChange('discountRate', 0);
                              } else if (Number(stagingItem.discountRate) > 20) {
                                handleStagingChange('discountRate', 20);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddItemToQuotation();
                              }
                            }}
                            placeholder="0.0%"
                            disabled={!stagingItem.productId && !stagingItem.productName}
                          />
                        </label>
                      </div>

                      {/* Add Product to Table / Edit Line Actions */}
                      {editingLineIndex === null ? (
                        <button
                          type="button"
                          className="allocation-primary quotation-add-item"
                          disabled={!stagingItem.productId && !stagingItem.productName}
                          onClick={handleAddItemToQuotation}
                          style={{
                            height: '36px',
                            minHeight: '36px',
                            padding: '8px 16px',
                            borderRadius: '6px',
                            fontSize: 'var(--erp-text-button)',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Add Product to Table
                        </button>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px', width: '100%' }}>
                          <button
                            type="button"
                            className="allocation-secondary"
                            onClick={resetStagingItem}
                            style={{
                              width: '100%',
                              height: '36px',
                              minHeight: '36px',
                              padding: '8px 16px',
                              borderRadius: '6px',
                              border: '1px solid #cbd5e1',
                              background: '#f8fafc',
                              color: '#334155',
                              fontSize: 'var(--erp-text-button)',
                              fontWeight: 600,
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                            title="Cancel edit"
                          >
                            Cancel Edit
                          </button>
                          <button
                            type="button"
                            className="allocation-primary"
                            disabled={!stagingItem.productId && !stagingItem.productName}
                            onClick={handleAddItemToQuotation}
                            style={{
                              width: '100%',
                              height: '36px',
                              minHeight: '36px',
                              padding: '8px 16px',
                              borderRadius: '6px',
                              fontSize: 'var(--erp-text-button)',
                              fontWeight: 600,
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                            title="Update edit"
                          >
                            Update Edit
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Workstation: Quoted Products Table & Financial Summary */}
                  <div className="quotation-items grn-items">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ fontSize: 'var(--erp-text-body)', fontWeight: 800, color: '#1e293b' }}>
                        Quoted items ({formData.items.length})
                      </span>
                      <span
                        style={{
                          fontSize: 'var(--erp-text-small)',
                          color: '#475569',
                          fontWeight: 600,
                          background: '#f1f5f9',
                          padding: '3px 10px',
                          borderRadius: '6px',
                        }}
                      >
                        Total units: <strong style={{ color: '#0284c7' }}>{totals.totalUnits}</strong>
                      </span>
                    </div>

                    <div className="quotation-table-scroll grn-table-scroll erp-table-scroll erp-table-frame">
                      <table className="glass-table erp-table pos-cart-table" style={{ margin: 0, width: '100%' }}>
                        <thead>
                          <tr>
                            <th className="erp-table-heading">Product</th>
                            <th className="quotation-number grn-number erp-table-heading">Qty</th>
                            <th className="quotation-number grn-number erp-table-heading">Unit Price</th>
                            <th className="quotation-number grn-number erp-table-heading">Discount</th>
                            <th className="quotation-number grn-number erp-table-heading">Line total</th>
                            <th className="quotation-number grn-number erp-table-heading erp-table-actions">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {formData.items.length === 0 ? (
                            <tr>
                              <td colSpan="6" className="quotation-empty grn-empty erp-table-cell">
                                <div className="quotation-empty-content">
                                  <span className="quotation-empty-icon" aria-hidden="true"><FileText size={24}/></span>
                                  <strong>No Quotation Products Added</strong>
                                  <p>Search for a product, enter its quantity and pricing, then click Add Product to Table.</p>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            formData.items.map((item, index) => (
                              <tr
                                key={item.productId || index}
                                className={editingLineIndex === index ? 'quotation-editing-row grn-editing-row' : ''}
                              >
                                <td className="erp-table-cell">
                                  <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.productName || '—'}</div>
                                  {item.productSku && (
                                    <div style={{ fontSize: 'var(--erp-text-caption)', fontFamily: 'monospace', fontWeight: 600, color: '#0284c7', marginTop: '1px', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {item.productSku}
                                    </div>
                                  )}
                                </td>
                                <td className="quotation-number grn-number erp-table-cell">{item.quantity}</td>
                                <td className="quotation-number grn-number erp-table-cell">
                                  Rs. {Number(item.unitPrice || 0).toFixed(2)}
                                </td>
                                <td className="quotation-number grn-number erp-table-cell">
                                  {Number(item.discountAmount || 0) > 0
                                    ? 'Rs. ' + Number(item.discountAmount).toFixed(2)
                                    : Number(item.discountRate || 0) > 0
                                    ? Number(item.discountRate) + '%'
                                    : '—'}
                                </td>
                                <td className="quotation-number grn-number erp-table-cell" style={{ fontWeight: 700, color: '#0f172a' }}>
                                  Rs. {Number(item.totalPrice || 0).toFixed(2)}
                                </td>
                                <td className="quotation-number grn-number erp-table-cell erp-table-actions">
                                  <div className="quotation-row-actions grn-row-actions">
                                    <button
                                      className="erp-table-icon-action"
                                      type="button"
                                      title="Edit line"
                                      aria-label={`Edit item ${index + 1}`}
                                      onClick={() => handleEditItem(index)}
                                    >
                                      <Edit2 size={14} />
                                    </button>
                                    <button
                                      className="erp-table-icon-action"
                                      data-tone="danger"
                                      type="button"
                                      title="Remove line"
                                      aria-label={`Remove item ${index + 1}`}
                                      onClick={() => requestRemove(index)}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Workstation Footer Actions: Discount & Net Total on the left + Action buttons on the right */}
                  <div
                    className="quotation-form-actions grn-form-actions"
                    style={{
                      padding: '8px 0 0 0',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      flexWrap: 'wrap',
                      width: '100%',
                      minWidth: 0,
                      boxSizing: 'border-box',
                    }}
                  >
                    {/* Left: Discount & Net Total */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '5px' }}>
                        <span style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: '#64748b' }}>
                          Discount:
                        </span>
                        <strong style={{ fontSize: 'var(--erp-text-caption)', fontWeight: 600, color: totals.discountAmount > 0 ? '#e11d48' : '#64748b', fontFamily: 'monospace' }}>
                          {totals.discountAmount > 0 ? '-' : ''}Rs. {Number(totals.discountAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </strong>
                      </div>

                      <span style={{ color: '#cbd5e1' }}>•</span>

                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '5px' }}>
                        <span style={{ fontSize: 'var(--erp-text-body)', fontWeight: 600, color: '#334155' }}>
                          Net Total:
                        </span>
                        <strong style={{ fontSize: 'var(--erp-text-body)', fontWeight: 700, color: '#0284c7', fontFamily: 'monospace' }}>
                          Rs. {Number(totals.netTotal || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </strong>
                      </div>
                    </div>

                    {/* Right: Action Buttons (Cancel, Save Draft, and Create/Update Quotation) */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto', flexShrink: 0 }}>
                      <button
                        type="button"
                        className="allocation-secondary quotation-cancel-btn"
                        onClick={() => setShowQuotationForm(false)}
                      >
                        Cancel
                      </button>

                      {/* Save Draft Button */}
                      {(!editingQuotationId || editingQuotationStatus === 'DRAFT') && (
                        <button
                          type="button"
                          className="allocation-secondary"
                          onClick={() => handleSaveQuotation('DRAFT')}
                          disabled={saving || !canSaveDraft}
                        >
                          {saving ? 'Saving...' : 'Save Draft'}
                        </button>
                      )}

                      {/* Create / Update Quotation Button */}
                      <button
                        type="button"
                        className="allocation-primary"
                        onClick={() => handleSaveQuotation('CREATED')}
                        disabled={
                          saving ||
                          (!formData.customerId && !formData.customerName.trim()) ||
                          formData.items.length === 0
                        }
                      >
                        {saving
                          ? 'Saving...'
                          : editingQuotationId && editingQuotationStatus !== 'DRAFT'
                          ? 'Update Quotation'
                          : 'Create Quotation'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inspection Modal */}
      {selectedQuotation && (
        <QuotationDetailsModal
          quotation={selectedQuotation}
          onClose={() => setSelectedQuotation(null)}
          onPrint={() => handlePrintQuotation(selectedQuotation)}
          onEdit={() => handleEditQuotation(selectedQuotation)}
          onCancel={() => handleCancelQuotation(selectedQuotation)}
          canManage={canManage}
        />
      )}

      {/* Add Customer Modal */}
      {showAddCustomerModal && (
        <AddQuotationCustomerModal
          onClose={() => {
            if (!savingCustomer) {
              setShowAddCustomerModal(false);
              setCustomerSaveError('');
            }
          }}
          onSave={handleSaveNewCustomer}
          busy={savingCustomer}
          error={customerSaveError}
        />
      )}

      {/* Status Change / Cancellation Reason Dialog */}
      {statusChangeDialog}
      {removalDialog}
    </div>
  );
});

function AddQuotationCustomerModal({ onSave, onClose, busy, error }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [localError, setLocalError] = useState('');

  const submit = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError('Customer name is required');
      return;
    }
    if (trimmed.length > 150) {
      setLocalError('Customer name must be 150 characters or less');
      return;
    }
    setLocalError('');
    await onSave({ name: trimmed, phone, email, address });
  };

  return (
    <div
      className="modal-backdrop purchasing-no-shadows quotation-customer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="erp-dialog quotation-customer-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-quotation-customer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="erp-dialog-header">
          <div className="quotation-customer-dialog-heading">
            <h3 id="add-quotation-customer-title" className="erp-dialog-title">
              Add Customer (Walk-in)
            </h3>
            <p className="quotation-customer-dialog-subtitle">
              Enter walk-in customer details for this quotation (not saved to customer master table).
            </p>
          </div>
          <button
            type="button"
            className="purchase-inspection-close quotation-customer-close"
            aria-label="Close dialog"
            disabled={busy}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <form className="quotation-customer-form" onSubmit={submit}>
          <div className="quotation-customer-field-group">
            <label htmlFor="new-quotation-customer-name" className="quotation-customer-label">
              Customer Name *
            </label>
            <input
              id="new-quotation-customer-name"
              className="erp-field"
              aria-label="Customer name"
              maxLength={150}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setLocalError('');
              }}
              placeholder="e.g. Walk-in Customer or Business Name"
              autoFocus
              disabled={busy}
            />
          </div>

          <div className="quotation-customer-field-group">
            <label htmlFor="new-quotation-customer-phone" className="quotation-customer-label">
              Phone Number
            </label>
            <input
              id="new-quotation-customer-phone"
              className="erp-field"
              type="tel"
              aria-label="Customer phone number"
              maxLength={25}
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setLocalError('');
              }}
              placeholder="e.g. 0771234567"
              disabled={busy}
            />
          </div>

          <div className="quotation-customer-field-group">
            <label htmlFor="new-quotation-customer-email" className="quotation-customer-label">
              Email Address
            </label>
            <input
              id="new-quotation-customer-email"
              className="erp-field"
              type="email"
              aria-label="Customer email address"
              maxLength={100}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setLocalError('');
              }}
              placeholder="e.g. customer@example.com"
              disabled={busy}
            />
          </div>

          <div className="quotation-customer-field-group">
            <label htmlFor="new-quotation-customer-address" className="quotation-customer-label">
              Address
            </label>
            <textarea
              id="new-quotation-customer-address"
              className="erp-field"
              aria-label="Customer address"
              rows={2}
              maxLength={250}
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setLocalError('');
              }}
              placeholder="e.g. 45 Harbour Road, Colombo"
              disabled={busy}
              style={{ resize: 'none' }}
            />
          </div>

          {(localError || error) && (
            <small className="sales-return-error" role="alert" style={{ color: '#e11d48', fontSize: '11px', fontWeight: 600 }}>
              {localError || error}
            </small>
          )}

          <div className="quotation-customer-dialog-actions">
            <button
              type="button"
              className="erp-button allocation-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className="erp-button allocation-primary erp-button-primary quotation-save-customer-btn"
              disabled={busy}
              onClick={submit}
            >
              {busy ? 'Saving…' : 'Add Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default QuotationView;
