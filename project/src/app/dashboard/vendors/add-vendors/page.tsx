"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { CountryFlagSelect, StateSelect, CitySelect } from "@/components/ui/location-pickers";
import { lookupLocationByPostal } from "@/lib/postalCodes";
import { useRouter, useSearchParams } from "next/navigation";

const VendorsPage = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const vendorId = searchParams.get("id");
  const isEditMode = !!vendorId;
  
  const [form, setForm] = useState({
    companyname: "",
    personname: "",
    email: "",
    phone: "",
    country: "",
    state: "",
    city: "",
    zip: "",
    address: "",
  });

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === "zip" && form.country && value.trim().length >= 3) {
      lookupLocationByPostal(form.country, value).then((loc) => {
        if (!loc) return;
        setForm((prev) => ({
          ...prev,
          city: loc.city || prev.city,
          state: loc.stateCode || prev.state,
        }));
        if (loc.stateCode) setSelectedState(loc.stateCode);
      });
    }
  };

  // Fetch vendor data when in edit mode
  useEffect(() => {
    const fetchVendor = async () => {
      if (vendorId) {
        try {
          const res = await fetch(`/api/vendors/${vendorId}`);
          const data = await res.json();
          
          if (data.vendor) {
            const vendor = data.vendor;
            setForm({
              companyname: vendor.CompanyName || "",
              personname: vendor.PersonName || "",
              email: vendor.Email || "",
              phone: vendor.Phone || "",
              country: vendor.Country || "",
              state: vendor.State || "",
              city: vendor.City || "",
              zip: vendor.Zip || "",
              address: vendor.Address || "",
            });
            
            // Set the selected values for dropdowns
            setSelectedCountry(vendor.Country || "");
            setSelectedState(vendor.State || "");
          }
        } catch (error) {
          console.error("Error fetching vendor:", error);
          toast.error("Failed to load vendor data");
        }
      }
    };

    fetchVendor();
  }, [vendorId]);

  const [, setSelectedCountry] = useState<string>("");
  const [, setSelectedState] = useState<string>("");

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!form.companyname.trim()) {
        toast.error("Company Name is required.");
        return;
      }
      if (!form.personname.trim()) {
        toast.error("Person Name is required.");
        return;
      }
      if (!form.country) {
        toast.error("Country is required.");
        return;
      }
      handleSubmit(e);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.companyname.trim()) {
      toast.error("Company Name is required.");
      return;
    }
    if (!form.personname.trim()) {
      toast.error("Person Name is required.");
      return;
    }
    if (!form.country) {
      toast.error("Country is required.");
      return;
    }

    const url = isEditMode ? `/api/vendors/${vendorId}` : "/api/add-vendors";
    const method = isEditMode ? "PUT" : "POST";

    const res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(form),
    });

    const data = await res.json();

    if (data.success) {
      toast.success(isEditMode ? "Vendor updated successfully!" : "Vendor added successfully!");
      if (!isEditMode) {
        setForm({
          companyname: "",
          personname: "",
          email: "",
          phone: "",
          country: "",
          state: "",
          city: "",
          zip: "",
          address: "",
        });
      }
    } else {
      toast.error(data.message);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-5xl mx-auto px-4 mt-10"
    >
      <Card className="w-full border-border shadow-sm rounded-2xl">
        <CardContent className="p-8">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white mb-6 text-center">
            {isEditMode ? "Edit Vendor" : "Add Vendor"}
          </h1>

          <form onSubmit={handleSubmit} className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1.5">
                <Label htmlFor="companyname">Company Name</Label>
                <Input
                  id="companyname"
                  name="companyname"
                  value={form.companyname}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                  required
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="personname">Person Name</Label>
                <Input
                  id="personname"
                  name="personname"
                  value={form.personname}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone</Label>
                <Input
                  id="phone"
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                  placeholder="0301 2345678"
                />
              </div>
            </div>

            {/* Country, State, City */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-1.5">
                <Label htmlFor="country">Country</Label>
                <CountryFlagSelect
                  valueType="isoCode"
                  value={form.country}
                  onValueChange={(value) => {
                    setForm({ ...form, country: value, state: "", city: "" });
                    setSelectedCountry(value);
                    setSelectedState("");
                  }}
                  placeholder="Select a country"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="state">State/Province</Label>
                <StateSelect
                  countryCode={form.country}
                  value={form.state}
                  onValueChange={(value) => {
                    setForm({ ...form, state: value, city: "" });
                    setSelectedState(value);
                  }}
                  disabled={!form.country}
                  placeholder="Select a state/Province"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="city">City</Label>
                <CitySelect
                  countryCode={form.country}
                  stateCode={form.state}
                  value={form.city}
                  onValueChange={(value) =>
                    setForm((prev) => ({ ...prev, city: value }))
                  }
                  onSelectWithPostal={({ city, postalCode, stateCode }) => {
                    setForm((prev) => ({
                      ...prev,
                      city,
                      ...(postalCode ? { zip: postalCode } : {}),
                      ...(stateCode ? { state: stateCode } : {}),
                    }));
                    if (stateCode) setSelectedState(stateCode);
                  }}
                  disabled={!form.country}
                  allowCustom
                  placeholder="Select a city"
                />
              </div>
            </div>

            {/* Zip, Address & Active Status */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
              {/* Zip Code */}
              <div className="space-y-1.5">
                <Label htmlFor="zip">Zip Code</Label>
                <Input
                  id="zip"
                  name="zip"
                  value={form.zip}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                />
              </div>

              {/* Address */}
              <div className="space-y-1.5">
                <Label htmlFor="address">Address</Label>
                <Input
                  id="address"
                  name="address"
                  value={form.address}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                />
              </div>
            </div>

            <div className="flex justify-end gap-4 pt-4">
              <Button
                type="button"
                variant="ghost"
                onClick={() => router.back()}
              >
                Back
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </motion.div>
  );
};

export default VendorsPage;
