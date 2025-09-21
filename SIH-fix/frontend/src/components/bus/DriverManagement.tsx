// ...existing code...
import { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Edit, Trash2, MoreVertical } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// ...existing code...
interface Driver {
  _id: string;
  name: string;
  licenseNumber?: string | null;
  contact?: string | null;
  status?: string;
  assignedBuses?: {
    _id?: string;
    busNumber?: string | null;
    route?: any;
    updatedAt?: string | null;
  }[];
  updatedAt?: string | null;
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export default function DriverManagement() {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchDrivers = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch(`${API_URL}/drivers`);
        if (!response.ok) {
          throw new Error(`Failed to fetch drivers: ${response.statusText}`);
        }
        const data = await response.json();
        setDrivers(data);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    };

    fetchDrivers();
  }, []);

  const getStatusBadge = (status: Driver['status']) => {
    switch (status) {
      case 'active':
        return <Badge variant="default" className="bg-green-500 hover:bg-green-600">Active</Badge>;
      case 'on_leave':
        return <Badge variant="secondary">On Leave</Badge>;
      case 'inactive':
        return <Badge variant="destructive">Inactive</Badge>;
      default:
        return <Badge variant="outline">{status || 'N/A'}</Badge>;
    }
  };

  // --- RENDER ---
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Driver Management</CardTitle>
            <CardDescription>Manage drivers and monitor their assigned routes</CardDescription>
          </div>
          <Button className="bg-orange-500 hover:bg-orange-600 text-white">
            <Plus className="mr-2 h-4 w-4" /> Add Driver
          </Button>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Driver List</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Driver</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Assigned Bus</TableHead>
                <TableHead>Route</TableHead>
                <TableHead>Last Updated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
          <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10">Loading drivers...</TableCell>
                </TableRow>
              ) : error ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10 text-red-500">{error}</TableCell>
                </TableRow>
              ) : drivers.length > 0 ? (
                // FLATTEN: render one row per assigned bus
                drivers.flatMap(driver =>
                  (driver.assignedBuses && driver.assignedBuses.length > 0
                    ? driver.assignedBuses.map(bus => ({ driver, bus }))
                    : [{ driver, bus: null }]
                  )
                ).map(({ driver, bus }, idx) => {
                  const assignedBusLabel = bus?.busNumber || 'N/A';
                  const routeLabel = bus?.route
                    ? (typeof bus.route === 'string' ? bus.route : `${bus.route.source || ''} → ${bus.route.destination || ''}`)
                    : 'N/A';
                  const latestUpdated = driver.updatedAt || bus?.updatedAt || null;
                  return (
                    <TableRow key={`${driver._id}-${bus?._id ?? idx}`}>
                      <TableCell>
                        <div className="font-medium">{driver.name}</div>
                        <div className="text-sm text-muted-foreground">{driver.licenseNumber}</div>
                      </TableCell>
                      <TableCell>{getStatusBadge((driver.status || '').toString() as Driver['status'])}</TableCell>
                      <TableCell>{assignedBusLabel}</TableCell>
                      <TableCell>{routeLabel}</TableCell>
                      <TableCell>{latestUpdated ? new Date(latestUpdated).toLocaleString() : 'N/A'}</TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="h-8 w-8 p-0">
                              <span className="sr-only">Open menu</span>
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>
                              <Edit className="mr-2 h-4 w-4" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem className="text-red-600 focus:text-red-600">
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-10">No drivers found.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
// ...existing code...